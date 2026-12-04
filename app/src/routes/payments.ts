import { sendError, sendJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { log } from '../lib/log.ts';
import type { Router } from '../lib/router.ts';
import { readBody } from '../lib/validate.ts';

const METHODS = ['card', 'cash'];

type PaymentRow = {
  id: string;
  booking_id: string;
  amount_pence: number;
  method: string;
  created_at: string;
};

export function register(router: Router): void {
  router.post('/bookings/:id/payments', async ({ req, res, params, db }) => {
    const booking = db.prepare('SELECT id, status, price_pence FROM bookings WHERE id = ?').get(params.id) as
      | { id: string; status: string; price_pence: number }
      | undefined;
    if (!booking) return sendError(res, 404, 'booking_not_found', 'Booking not found');

    const body = await readBody(req, { amountPence: 'int', method: 'string' });
    if (!body.ok) return sendError(res, 400, 'invalid_body', body.errors.join('; '));

    const { amountPence, method } = body.value;
    if (amountPence <= 0) return sendError(res, 400, 'invalid_body', 'amountPence must be greater than 0');
    if (!METHODS.includes(method)) return sendError(res, 400, 'invalid_body', 'method must be card or cash');
    if (booking.status === 'paid') return sendError(res, 409, 'already_paid', 'Booking is already paid');

    const row: PaymentRow = { id: newId('pay'), booking_id: booking.id, amount_pence: amountPence, method, created_at: new Date().toISOString() };
    db.prepare('INSERT INTO payments (id, booking_id, amount_pence, method, created_at) VALUES (?, ?, ?, ?, ?)').run(
      row.id,
      row.booking_id,
      row.amount_pence,
      row.method,
      row.created_at,
    );

    const { paidPence } = db
      .prepare('SELECT COALESCE(SUM(amount_pence), 0) AS paidPence FROM payments WHERE booking_id = ?')
      .get(booking.id) as { paidPence: number };
    let bookingStatus = booking.status;
    if (paidPence >= booking.price_pence) {
      bookingStatus = 'paid';
      db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(bookingStatus, booking.id);
    }

    log.info('payment.recorded', { paymentId: row.id, bookingId: booking.id, amountPence, bookingStatus });
    sendJson(res, 201, {
      id: row.id,
      bookingId: row.booking_id,
      amountPence: row.amount_pence,
      method: row.method,
      createdAt: row.created_at,
      bookingStatus,
    });
  });
}
