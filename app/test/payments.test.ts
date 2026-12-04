import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { api, createBooking, startTestServer, type TestServer } from './helpers.ts';

describe('payments', () => {
  let server: TestServer;
  before(async () => {
    server = await startTestServer();
  });
  after(() => server.close());

  test('POST /bookings/:id/payments marks the booking paid once fully paid', async () => {
    const { booking } = await createBooking(server.baseUrl, { pricePence: 800 });

    const part = await api(server.baseUrl, 'POST', `/bookings/${booking.id}/payments`, { amountPence: 500, method: 'cash' });
    assert.equal(part.status, 201);
    assert.match(part.body.id, /^pay_[0-9a-z]{12}$/);
    assert.equal(part.body.bookingStatus, 'confirmed');

    const rest = await api(server.baseUrl, 'POST', `/bookings/${booking.id}/payments`, { amountPence: 300, method: 'card' });
    assert.equal(rest.status, 201);
    assert.equal(rest.body.bookingStatus, 'paid');

    const detail = await api(server.baseUrl, 'GET', `/bookings/${booking.id}`);
    assert.equal(detail.body.status, 'paid');
    assert.equal(detail.body.paidPence, 800);
  });

  test('POST /bookings/:id/payments rejects a bad amount or method', async () => {
    const { booking } = await createBooking(server.baseUrl);
    const zero = await api(server.baseUrl, 'POST', `/bookings/${booking.id}/payments`, { amountPence: 0, method: 'card' });
    assert.equal(zero.status, 400);
    const pounds = await api(server.baseUrl, 'POST', `/bookings/${booking.id}/payments`, { amountPence: 6.5, method: 'card' });
    assert.equal(pounds.status, 400);
    const cheque = await api(server.baseUrl, 'POST', `/bookings/${booking.id}/payments`, { amountPence: 650, method: 'cheque' });
    assert.equal(cheque.status, 400);
    assert.equal(cheque.body.error.code, 'invalid_body');
  });

  test('POST /bookings/:id/payments returns 404 for an unknown booking', async () => {
    const res = await api(server.baseUrl, 'POST', '/bookings/bkg_missing/payments', { amountPence: 650, method: 'card' });
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'booking_not_found');
  });

  test('POST /bookings/:id/payments rejects payment on a paid booking', async () => {
    const { booking } = await createBooking(server.baseUrl, { pricePence: 650 });
    await api(server.baseUrl, 'POST', `/bookings/${booking.id}/payments`, { amountPence: 650, method: 'card' });
    const res = await api(server.baseUrl, 'POST', `/bookings/${booking.id}/payments`, { amountPence: 100, method: 'card' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'already_paid');
  });
});
