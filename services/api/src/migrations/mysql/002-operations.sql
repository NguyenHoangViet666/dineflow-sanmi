CREATE TABLE IF NOT EXISTS employees (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  username VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  role VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  active TINYINT NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  password_hash CHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  password_salt CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  failed_attempts TINYINT NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
  locked_until_ms BIGINT,
  must_change_password TINYINT NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
  CHECK (username = LOWER(username)),
  CHECK (role IN ('receptionist', 'waiter', 'kitchen', 'cashier', 'manager', 'admin'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS employee_tokens (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  employee_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at_ms BIGINT NOT NULL,
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  INDEX employee_tokens_expiry (expires_at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS dining_sessions (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  table_code VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  starts_at_ms BIGINT NOT NULL,
  occupied_until_ms BIGINT,
  released_at_ms BIGINT,
  reservation_code VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
  opened_by VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
  waiter_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
  guests INT CHECK (guests > 0),
  request_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin,
  request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
  active_table_code VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin
    GENERATED ALWAYS AS (CASE WHEN released_at_ms IS NULL THEN table_code ELSE NULL END) STORED,
  FOREIGN KEY (table_code) REFERENCES dining_tables(code),
  FOREIGN KEY (reservation_code) REFERENCES reservations(code),
  FOREIGN KEY (opened_by) REFERENCES employees(id),
  FOREIGN KEY (waiter_id) REFERENCES employees(id),
  CHECK (occupied_until_ms > starts_at_ms),
  CHECK (released_at_ms >= starts_at_ms),
  UNIQUE KEY open_dining_session (active_table_code),
  UNIQUE KEY dining_sessions_request (opened_by, request_key),
  INDEX dining_sessions_waiter (waiter_id, released_at_ms, starts_at_ms),
  INDEX dining_sessions_table (table_code, released_at_ms, starts_at_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS staff_actions (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  action VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_code VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin,
  session_id BIGINT,
  details_json JSON NOT NULL,
  occurred_at_ms BIGINT NOT NULL,
  FOREIGN KEY (actor_id) REFERENCES employees(id),
  FOREIGN KEY (reservation_code) REFERENCES reservations(code),
  FOREIGN KEY (session_id) REFERENCES dining_sessions(id),
  INDEX staff_actions_reservation (reservation_code, action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
