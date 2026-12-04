import { sendError, sendJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { log } from '../lib/log.ts';
import type { Router } from '../lib/router.ts';
import { readBody } from '../lib/validate.ts';

// status: 'confirmed' when booked, 'paid' once payments cover price_pence.
type BookingRow = {
  id: string;
  session_id: string;
  child_id: string;
  status: string;
  price_pence: number;
  created_at: string;
};

function toBooking(row: BookingRow) {
  return {
    id: row.id,
    sessionId: row.session_id,
    childId: row.child_id,
    status: row.status,
    pricePence: row.price_pence,
    createdAt: row.created_at,
  };
}

export function register(router: Router): void {
  router.post('/bookings', async ({ req, res, db }) => {
    const body = await readBody(req, { sessionId: 'string', childId: 'string' });
    if (!body.ok) return sendError(res, 400, 'invalid_body', body.errors.join('; '));
    const { sessionId, childId } = body.value;

    const session = db.prepare('SELECT id, age_band, capacity, price_pence FROM sessions WHERE id = ?').get(sessionId) as
      | { id: string; age_band: string; capacity: number; price_pence: number }
      | undefined;
    if (!session) return sendError(res, 404, 'session_not_found', 'Session not found');

    const child = db.prepare('SELECT id, age_band FROM children WHERE id = ?').get(childId) as { id: string; age_band: string } | undefined;
    if (!child) return sendError(res, 404, 'child_not_found', 'Child not found');

    if (child.age_band !== session.age_band) {
      return sendError(res, 409, 'wrong_age_band', 'Child is not in the age band for this session');
    }
    const existing = db.prepare('SELECT id FROM bookings WHERE session_id = ? AND child_id = ?').get(sessionId, childId);
    if (existing) return sendError(res, 409, 'already_booked', 'Child is already booked on this session');

    const { booked } = db
      .prepare("SELECT COUNT(*) AS booked FROM bookings WHERE session_id = ? AND status IN ('confirmed', 'paid')")
      .get(sessionId) as { booked: number };
    if (booked >= session.capacity) return sendError(res, 409, 'session_full', 'Session is full');

    const row: BookingRow = {
      id: newId('bkg'),
      session_id: sessionId,
      child_id: childId,
      status: 'confirmed',
      price_pence: session.price_pence,
      created_at: new Date().toISOString(),
    };
    db.prepare('INSERT INTO bookings (id, session_id, child_id, status, price_pence, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      row.id,
      row.session_id,
      row.child_id,
      row.status,
      row.price_pence,
      row.created_at,
    );

    log.info('booking.created', { bookingId: row.id, sessionId, childId, pricePence: row.price_pence });
    sendJson(res, 201, toBooking(row));
  });

  router.get('/bookings/:id', ({ res, params, db }) => {
    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(params.id) as BookingRow | undefined;
    if (!row) return sendError(res, 404, 'booking_not_found', 'Booking not found');

    const { paidPence } = db
      .prepare('SELECT COALESCE(SUM(amount_pence), 0) AS paidPence FROM payments WHERE booking_id = ?')
      .get(row.id) as { paidPence: number };
    sendJson(res, 200, { ...toBooking(row), paidPence });
  });

  router.get('/parents/:id/bookings', ({ res, params, db }) => {
    const parent = db.prepare('SELECT id FROM parents WHERE id = ?').get(params.id);
    if (!parent) return sendError(res, 404, 'parent_not_found', 'Parent not found');

    const rows = db
      .prepare(
        'SELECT bookings.* FROM bookings JOIN children ON children.id = bookings.child_id WHERE children.parent_id = ? ORDER BY bookings.created_at, bookings.id',
      )
      .all(params.id) as BookingRow[];
    sendJson(res, 200, { bookings: rows.map(toBooking) });
  });
}
