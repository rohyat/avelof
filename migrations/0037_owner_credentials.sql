CREATE TABLE owner_credentials (
  credential_key TEXT PRIMARY KEY NOT NULL CHECK (credential_key IN ('username', 'password', 'bookings', 'pdf', 'session_epoch')),
  credential_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
