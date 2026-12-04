CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount_pence INTEGER NOT NULL,
  method TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_payments_booking_id ON payments(booking_id);
