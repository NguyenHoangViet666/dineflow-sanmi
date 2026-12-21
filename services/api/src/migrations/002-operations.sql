CREATE TABLE employees (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE CHECK (username = lower(username)),
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('receptionist', 'waiter', 'kitchen', 'cashier', 'manager', 'admin')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
  locked_until_ms INTEGER,
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1))
) STRICT;

CREATE TABLE employee_tokens (
  token_hash TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  expires_at_ms INTEGER NOT NULL
) STRICT;

CREATE INDEX employee_tokens_expiry ON employee_tokens (expires_at_ms);

ALTER TABLE reservations ADD COLUMN late_decision TEXT CHECK (late_decision = 'hold');

ALTER TABLE dining_sessions ADD COLUMN reservation_code TEXT REFERENCES reservations(code);
ALTER TABLE dining_sessions ADD COLUMN opened_by TEXT REFERENCES employees(id);
ALTER TABLE dining_sessions ADD COLUMN waiter_id TEXT REFERENCES employees(id);
ALTER TABLE dining_sessions ADD COLUMN guests INTEGER CHECK (guests > 0);
ALTER TABLE dining_sessions ADD COLUMN request_key TEXT;
ALTER TABLE dining_sessions ADD COLUMN request_hash TEXT;

CREATE UNIQUE INDEX dining_sessions_reservation ON dining_sessions (reservation_code)
  WHERE reservation_code IS NOT NULL;
CREATE UNIQUE INDEX dining_sessions_request ON dining_sessions (opened_by, request_key)
  WHERE request_key IS NOT NULL;
CREATE INDEX dining_sessions_waiter ON dining_sessions (waiter_id, starts_at_ms)
  WHERE released_at_ms IS NULL;

CREATE TABLE staff_actions (
  id INTEGER PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES employees(id),
  action TEXT NOT NULL,
  reservation_code TEXT REFERENCES reservations(code),
  session_id INTEGER REFERENCES dining_sessions(id),
  details_json TEXT NOT NULL CHECK (json_valid(details_json)),
  occurred_at_ms INTEGER NOT NULL
) STRICT;
