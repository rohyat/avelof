CREATE TABLE owner_bookings (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL COLLATE NOCASE UNIQUE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  details TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX owner_bookings_dates ON owner_bookings (start_date, end_date);
