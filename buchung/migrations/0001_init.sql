-- Frei-und-Fritz Buchungstool (PoC)
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY NOT NULL,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL,
  arrival_date TEXT NOT NULL,
  departure_date TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  unifi_visitor_id TEXT,
  pin_ciphertext TEXT,
  sync_status TEXT NOT NULL CHECK (sync_status IN ('ok', 'pending', 'error')),
  last_error TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings_dates_status
  ON bookings (status, arrival_date, departure_date);

CREATE INDEX IF NOT EXISTS idx_bookings_sync
  ON bookings (sync_status, ends_at);