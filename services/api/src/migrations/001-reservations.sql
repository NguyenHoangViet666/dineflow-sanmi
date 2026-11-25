CREATE TABLE dining_tables (
  code TEXT PRIMARY KEY,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE reservations (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  guests INTEGER NOT NULL CHECK (guests > 0),
  table_code TEXT NOT NULL REFERENCES dining_tables(code),
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'canceled', 'checked-in', 'needs-attention', 'no-show')),
  starts_at_ms INTEGER NOT NULL,
  occupied_until_ms INTEGER NOT NULL CHECK (occupied_until_ms > starts_at_ms),
  service_minutes INTEGER NOT NULL CHECK (service_minutes > 0),
  cleanup_minutes INTEGER NOT NULL CHECK (cleanup_minutes >= 0),
  late_minutes INTEGER NOT NULL CHECK (late_minutes >= 0),
  created_at_ms INTEGER NOT NULL,
  canceled_at_ms INTEGER,
  request_key TEXT NOT NULL UNIQUE,
  request_hash TEXT NOT NULL
) STRICT;

CREATE INDEX reservation_occupancy ON reservations (table_code, starts_at_ms, occupied_until_ms)
  WHERE status IN ('confirmed', 'needs-attention', 'checked-in');

CREATE TABLE dining_sessions (
  id INTEGER PRIMARY KEY,
  table_code TEXT NOT NULL REFERENCES dining_tables(code),
  starts_at_ms INTEGER NOT NULL,
  occupied_until_ms INTEGER CHECK (occupied_until_ms > starts_at_ms),
  released_at_ms INTEGER CHECK (released_at_ms >= starts_at_ms)
) STRICT;

CREATE UNIQUE INDEX open_dining_session ON dining_sessions (table_code)
  WHERE released_at_ms IS NULL;
