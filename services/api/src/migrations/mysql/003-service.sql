CREATE TABLE IF NOT EXISTS service_state (
  session_id BIGINT PRIMARY KEY,
  stage ENUM('open','billing','cleaning','closed') NOT NULL DEFAULT 'open',
  version INT NOT NULL DEFAULT 1,
  FOREIGN KEY (session_id) REFERENCES dining_sessions(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS kitchen_stations (
  code VARCHAR(16) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  accepting BOOLEAN NOT NULL DEFAULT TRUE,
  version INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS station_assignments (
  employee_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  station_code VARCHAR(16) NOT NULL,
  PRIMARY KEY (employee_id, station_code),
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (station_code) REFERENCES kitchen_stations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS menu_items (
  id VARCHAR(80) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  price INT NOT NULL CHECK (price > 0),
  availability ENUM('available','sold-out') NOT NULL,
  station_code VARCHAR(16) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  FOREIGN KEY (station_code) REFERENCES kitchen_stations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS order_batches (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  session_id BIGINT NOT NULL,
  waiter_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_key VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  created_at_ms BIGINT NOT NULL,
  UNIQUE (session_id, request_key),
  FOREIGN KEY (session_id) REFERENCES dining_sessions(id),
  FOREIGN KEY (waiter_id) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS kitchen_tickets (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  batch_id BIGINT NOT NULL,
  station_code VARCHAR(16) NOT NULL,
  UNIQUE (batch_id, station_code),
  FOREIGN KEY (batch_id) REFERENCES order_batches(id),
  FOREIGN KEY (station_code) REFERENCES kitchen_stations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  ticket_id BIGINT NOT NULL,
  menu_item_id VARCHAR(80) NOT NULL,
  name VARCHAR(150) NOT NULL,
  price_vnd INT NOT NULL CHECK (price_vnd > 0),
  note VARCHAR(240) NOT NULL,
  state ENUM('pending','preparing','ready','served','issue','canceled') NOT NULL DEFAULT 'pending',
  issue_reason VARCHAR(240),
  version INT NOT NULL DEFAULT 1,
  FOREIGN KEY (ticket_id) REFERENCES kitchen_tickets(id),
  FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS cancellation_requests (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  item_id BIGINT NOT NULL,
  requested_by VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reason VARCHAR(240) NOT NULL,
  item_version INT NOT NULL,
  decision ENUM('approve','reject'),
  decided_by VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
  decision_reason VARCHAR(240),
  pending_item BIGINT GENERATED ALWAYS AS (IF(decision IS NULL, item_id, NULL)) STORED UNIQUE,
  FOREIGN KEY (item_id) REFERENCES order_items(id),
  FOREIGN KEY (requested_by) REFERENCES employees(id),
  FOREIGN KEY (decided_by) REFERENCES employees(id),
  CHECK (requested_by <> decided_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bills (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  session_id BIGINT NOT NULL UNIQUE,
  total_vnd BIGINT NOT NULL CHECK (total_vnd > 0),
  status ENUM('pending','void','paid') NOT NULL,
  version INT NOT NULL DEFAULT 1,
  FOREIGN KEY (session_id) REFERENCES dining_sessions(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bill_lines (
  bill_id BIGINT NOT NULL,
  item_id BIGINT NOT NULL UNIQUE,
  PRIMARY KEY (bill_id, item_id),
  FOREIGN KEY (bill_id) REFERENCES bills(id),
  FOREIGN KEY (item_id) REFERENCES order_items(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  bill_id BIGINT NOT NULL UNIQUE,
  cashier_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  method ENUM('cash','transfer') NOT NULL,
  amount_vnd BIGINT NOT NULL CHECK (amount_vnd > 0),
  tendered_vnd BIGINT,
  change_vnd BIGINT NOT NULL CHECK (change_vnd >= 0),
  request_key VARCHAR(128) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  paid_at_ms BIGINT NOT NULL,
  UNIQUE (cashier_id, request_key),
  FOREIGN KEY (bill_id) REFERENCES bills(id),
  FOREIGN KEY (cashier_id) REFERENCES employees(id),
  CHECK ((method='transfer' AND tendered_vnd IS NULL AND change_vnd=0)
    OR (method='cash' AND tendered_vnd IS NOT NULL AND tendered_vnd=amount_vnd+change_vnd))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS complaints (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  bill_id BIGINT NOT NULL,
  actor_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reason VARCHAR(240) NOT NULL,
  created_at_ms BIGINT NOT NULL,
  FOREIGN KEY (bill_id) REFERENCES bills(id),
  FOREIGN KEY (actor_id) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
