CREATE TABLE IF NOT EXISTS quick_pins (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  pin_encrypted TEXT NOT NULL,
  unifi_visitor_id TEXT,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quick_pins_created
  ON quick_pins (created_at);