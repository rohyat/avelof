CREATE TABLE guest_management (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  start_date TEXT NOT NULL,
  days INTEGER NOT NULL,
  people INTEGER NOT NULL,
  price_per_person REAL NOT NULL,
  comment TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX guest_management_updated ON guest_management (updated_at DESC, id DESC);