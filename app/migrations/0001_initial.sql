CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  age_band TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  capacity INTEGER NOT NULL,
  price_pence INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE parents (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE children (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL REFERENCES parents(id),
  first_name TEXT NOT NULL,
  age_band TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  child_id TEXT NOT NULL REFERENCES children(id),
  status TEXT NOT NULL,
  price_pence INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (session_id, child_id)
);

CREATE INDEX idx_children_parent_id ON children(parent_id);
CREATE INDEX idx_bookings_session_id ON bookings(session_id);
CREATE INDEX idx_bookings_child_id ON bookings(child_id);
