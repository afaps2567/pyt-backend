CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(50) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL,
  name VARCHAR(100) NOT NULL,
  plate VARCHAR(20),
  driver_id VARCHAR(20) UNIQUE,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS jobs (
  id SERIAL PRIMARY KEY,
  job_code VARCHAR(30) UNIQUE NOT NULL,
  driver_id VARCHAR(20) REFERENCES users(driver_id),
  truck VARCHAR(20),
  from_location TEXT NOT NULL,
  to_location TEXT NOT NULL,
  cargo TEXT,
  status VARCHAR(20) DEFAULT 'pending',
  mile_start VARCHAR(20),
  mile_end VARCHAR(20),
  photo_start TEXT,
  photo_end TEXT,
  gps_start JSONB,
  gps_end JSONB,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS gps_logs (
  id SERIAL PRIMARY KEY,
  job_id INT REFERENCES jobs(id),
  lat DECIMAL(10,6),
  lng DECIMAL(10,6),
  speed INT DEFAULT 0,
  logged_at TIMESTAMP DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS job_events (
  id SERIAL PRIMARY KEY,
  job_id INT REFERENCES jobs(id),
  event_type VARCHAR(30),
  note TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO users(username,password,role,name) VALUES
('admin','$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','admin','ผู้ดูแลระบบ')
ON CONFLICT(username) DO NOTHING;
INSERT INTO users(username,password,role,name) VALUES
('manager1','$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','manager','สุภาพร รักดี')
ON CONFLICT(username) DO NOTHING;
INSERT INTO users(username,password,role,name,plate,driver_id) VALUES
('driver1','$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','driver','สมชาย ใจดี','กข-1234','D001')
ON CONFLICT(username) DO NOTHING;
INSERT INTO users(username,password,role,name,plate,driver_id) VALUES
('driver2','$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi','driver','วิชัย มั่นคง','ขค-5678','D002')
ON CONFLICT(username) DO NOTHING;
