CREATE TABLE IF NOT EXISTS schedule_lock (
  id TINYINT PRIMARY KEY,
  CHECK (id = 1)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS dining_tables (
  code VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  capacity INT NOT NULL CHECK (capacity > 0),
  active TINYINT NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reservations (
  code VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(15) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  date DATE NOT NULL,
  time CHAR(5) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  guests INT NOT NULL CHECK (guests > 0),
  table_code VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  starts_at_ms BIGINT NOT NULL,
  occupied_until_ms BIGINT NOT NULL,
  service_minutes INT NOT NULL CHECK (service_minutes > 0),
  cleanup_minutes INT NOT NULL CHECK (cleanup_minutes >= 0),
  late_minutes INT NOT NULL CHECK (late_minutes >= 0),
  created_at_ms BIGINT NOT NULL,
  canceled_at_ms BIGINT,
  request_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  late_decision VARCHAR(4) CHARACTER SET ascii COLLATE ascii_bin,
  FOREIGN KEY (table_code) REFERENCES dining_tables(code),
  CHECK (status IN ('confirmed', 'canceled', 'checked-in', 'needs-attention', 'no-show')),
  CHECK (occupied_until_ms > starts_at_ms),
  CHECK (late_decision = 'hold'),
  INDEX reservation_occupancy (table_code, starts_at_ms, occupied_until_ms, status),
  INDEX reservations_by_date (date, starts_at_ms, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
