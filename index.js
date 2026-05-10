const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const multer = require('multer');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('/app/uploads'));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = '/app/uploads';
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => { cb(null, Date.now() + '-' + file.originalname); }
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try { req.user = jwt.verify(token, process.env.JWT_SECRET || 'pyt-secret-2024'); next(); }
  catch { res.status(401).json({ error: 'Invalid token' }); }
}

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    const user = result.rows[0];
    if (!user) return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role, name: user.name, plate: user.plate, driver_id: user.driver_id },
      process.env.JWT_SECRET || 'pyt-secret-2024', { expiresIn: '7d' }
    );
    res.json({ token, user: { id: user.id, username: user.username, role: user.role, name: user.name, plate: user.plate, driver_id: user.driver_id } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/auth/me', auth, async (req, res) => {
  const result = await pool.query('SELECT id,username,role,name,plate,driver_id FROM users WHERE id=$1', [req.user.id]);
  res.json(result.rows[0]);
});

app.get('/api/users', auth, async (req, res) => {
  const result = await pool.query('SELECT id,username,role,name,plate,driver_id,created_at FROM users ORDER BY role,name');
  res.json(result.rows);
});

app.post('/api/users', auth, async (req, res) => {
  try {
    const { username, password, role, name, plate, driver_id } = req.body;
    const hashed = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users(username,password,role,name,plate,driver_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,username,role,name,plate,driver_id',
      [username, hashed, role, name, plate, driver_id]
    );
    res.json(result.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/jobs', auth, async (req, res) => {
  let query = 'SELECT j.*,u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id=u.driver_id ORDER BY j.created_at DESC';
  const params = [];
  if (req.user.role === 'driver') {
    query = 'SELECT j.*,u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id=u.driver_id WHERE j.driver_id=$1 ORDER BY j.created_at DESC';
    params.push(req.user.driver_id);
  }
  const result = await pool.query(query, params);
  res.json(result.rows);
});

app.post('/api/jobs', auth, async (req, res) => {
  try {
    const { driver_id, truck, from_location, to_location, cargo } = req.body;
    const job_code = 'J-' + Date.now().toString().slice(-6);
    const result = await pool.query(
      'INSERT INTO jobs(job_code,driver_id,truck,from_location,to_location,cargo,status,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [job_code, driver_id, truck, from_location, to_location, cargo, 'pending', req.user.id]
    );
    const job = result.rows[0];
    io.emit('job_created', job);
    res.json(job);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.patch('/api/jobs/:id/accept', auth, upload.single('photo'), async (req, res) => {
  try {
    const { mile_start, gps_lat, gps_lng } = req.body;
    const photo_start = req.file ? '/uploads/' + req.file.filename : null;
    const result = await pool.query(
      "UPDATE jobs SET status='accepted',mile_start=$1,gps_start=$2,photo_start=$3,updated_at=NOW() WHERE id=$4 RETURNING *",
      [mile_start, JSON.stringify({ lat: gps_lat, lng: gps_lng }), photo_start, req.params.id]
    );
    const job = result.rows[0];
    await pool.query('INSERT INTO job_events(job_id,event_type,note) VALUES($1,$2,$3)', [job.id, 'accepted', 'ไมล์: ' + mile_start]);
    io.emit('job_updated', job);
    res.json(job);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.patch('/api/jobs/:id/start', auth, async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE jobs SET status='in_progress',updated_at=NOW() WHERE id=$1 RETURNING *", [req.params.id]
    );
    const job = result.rows[0];
    await pool.query('INSERT INTO job_events(job_id,event_type) VALUES($1,$2)', [job.id, 'started']);
    io.emit('job_updated', job);
    res.json(job);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.patch('/api/jobs/:id/complete', auth, upload.single('photo'), async (req, res) => {
  try {
    const { mile_end, gps_lat, gps_lng } = req.body;
    const photo_end = req.file ? '/uploads/' + req.file.filename : null;
    const result = await pool.query(
      "UPDATE jobs SET status='completed',mile_end=$1,gps_end=$2,photo_end=$3,updated_at=NOW() WHERE id=$4 RETURNING *",
      [mile_end, JSON.stringify({ lat: gps_lat, lng: gps_lng }), photo_end, req.params.id]
    );
    const job = result.rows[0];
    await pool.query('INSERT INTO job_events(job_id,event_type,note) VALUES($1,$2,$3)', [job.id, 'completed', 'ไมล์จบ: ' + mile_end]);
    io.emit('job_updated', job);
    res.json(job);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/gps', auth, async (req, res) => {
  try {
    const { job_id, lat, lng, speed } = req.body;
    await pool.query('INSERT INTO gps_logs(job_id,lat,lng,speed) VALUES($1,$2,$3,$4)', [job_id, lat, lng, speed]);
    io.emit('gps_update', { job_id, lat, lng, speed, timestamp: new Date() });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/gps/:job_id', auth, async (req, res) => {
  const result = await pool.query('SELECT * FROM gps_logs WHERE job_id=$1 ORDER BY logged_at ASC', [req.params.job_id]);
  res.json(result.rows);
});

app.get('/health', (req, res) => res.json({ status: 'ok', company: 'PYT Logistics 2012' }));

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  socket.on('disconnect', () => console.log('Client disconnected:', socket.id));
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log('PYT Logistics API running on port ' + PORT));
