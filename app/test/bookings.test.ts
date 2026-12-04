import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { api, createBooking, createChild, createParent, createSession, startTestServer, type TestServer } from './helpers.ts';

describe('bookings', () => {
  let server: TestServer;
  before(async () => {
    server = await startTestServer();
  });
  after(() => server.close());

  test('POST /bookings books a child and copies the session price', async () => {
    const session = await createSession(server.baseUrl, { pricePence: 725 });
    const parent = await createParent(server.baseUrl);
    const child = await createChild(server.baseUrl, parent.id);
    const res = await api(server.baseUrl, 'POST', '/bookings', { sessionId: session.id, childId: child.id });
    assert.equal(res.status, 201);
    assert.match(res.body.id, /^bkg_[0-9a-z]{12}$/);
    assert.equal(res.body.status, 'confirmed');
    assert.equal(res.body.pricePence, 725);

    const detail = await api(server.baseUrl, 'GET', `/sessions/${session.id}`);
    assert.equal(detail.body.spacesLeft, 9);
  });

  test('POST /bookings rejects an invalid body', async () => {
    const res = await api(server.baseUrl, 'POST', '/bookings', { sessionId: 42 });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_body');
  });

  test('POST /bookings returns 404 for an unknown session or child', async () => {
    const session = await createSession(server.baseUrl);
    const noSession = await api(server.baseUrl, 'POST', '/bookings', { sessionId: 'ses_missing', childId: 'chd_missing' });
    assert.equal(noSession.status, 404);
    assert.equal(noSession.body.error.code, 'session_not_found');
    const noChild = await api(server.baseUrl, 'POST', '/bookings', { sessionId: session.id, childId: 'chd_missing' });
    assert.equal(noChild.status, 404);
    assert.equal(noChild.body.error.code, 'child_not_found');
  });

  test('POST /bookings rejects the wrong age band', async () => {
    const session = await createSession(server.baseUrl, { ageBand: '8-10' });
    const parent = await createParent(server.baseUrl);
    const child = await createChild(server.baseUrl, parent.id, '2-4');
    const res = await api(server.baseUrl, 'POST', '/bookings', { sessionId: session.id, childId: child.id });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'wrong_age_band');
  });

  test('POST /bookings rejects a full session and a double booking', async () => {
    const { session, parent, child } = await createBooking(server.baseUrl, { capacity: 1 });
    const again = await api(server.baseUrl, 'POST', '/bookings', { sessionId: session.id, childId: child.id });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'already_booked');

    const sibling = await createChild(server.baseUrl, parent.id);
    const full = await api(server.baseUrl, 'POST', '/bookings', { sessionId: session.id, childId: sibling.id });
    assert.equal(full.status, 409);
    assert.equal(full.body.error.code, 'session_full');
  });

  test('GET /bookings/:id returns the booking with paidPence', async () => {
    const { booking } = await createBooking(server.baseUrl);
    const res = await api(server.baseUrl, 'GET', `/bookings/${booking.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, booking.id);
    assert.equal(res.body.paidPence, 0);
  });

  test('GET /bookings/:id returns 404 for an unknown booking', async () => {
    const res = await api(server.baseUrl, 'GET', '/bookings/bkg_missing');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'booking_not_found');
  });

  test('GET /parents/:id/bookings lists bookings without contact details', async () => {
    const { booking, parent } = await createBooking(server.baseUrl);
    const res = await api(server.baseUrl, 'GET', `/parents/${parent.id}/bookings`);
    assert.equal(res.status, 200);
    assert.equal(res.body.bookings.length, 1);
    assert.equal(res.body.bookings[0].id, booking.id);
    assert.ok(!JSON.stringify(res.body).includes('example.com'));
  });

  test('GET /parents/:id/bookings returns 404 for an unknown parent', async () => {
    const res = await api(server.baseUrl, 'GET', '/parents/par_missing/bookings');
    assert.equal(res.status, 404);
  });
});
