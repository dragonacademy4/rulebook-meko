import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { api, createSession, startTestServer, type TestServer } from './helpers.ts';

describe('sessions', () => {
  let server: TestServer;
  before(async () => {
    server = await startTestServer();
  });
  after(() => server.close());

  test('POST /sessions creates a session', async () => {
    const res = await api(server.baseUrl, 'POST', '/sessions', {
      title: 'Junior Coders',
      ageBand: '8-10',
      startsAt: '2026-12-05T11:15:00Z',
      durationMinutes: 75,
      capacity: 14,
      pricePence: 1050,
    });
    assert.equal(res.status, 201);
    assert.match(res.body.id, /^ses_[0-9a-z]{12}$/);
    assert.equal(res.body.ageBand, '8-10');
    assert.equal(res.body.pricePence, 1050);
    assert.equal(res.body.startsAt, '2026-12-05T11:15:00Z');
  });

  test('POST /sessions rejects a missing field', async () => {
    const res = await api(server.baseUrl, 'POST', '/sessions', { title: 'No details' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_body');
  });

  test('POST /sessions rejects an unknown age band and a bad date', async () => {
    const base = { title: 'Mini Movers', durationMinutes: 45, capacity: 10, pricePence: 650 };
    const badBand = await api(server.baseUrl, 'POST', '/sessions', { ...base, ageBand: '3-5', startsAt: '2026-12-05T09:00:00Z' });
    assert.equal(badBand.status, 400);
    const badDate = await api(server.baseUrl, 'POST', '/sessions', { ...base, ageBand: '2-4', startsAt: '05/12/2026' });
    assert.equal(badDate.status, 400);
  });

  test('POST /sessions rejects malformed JSON', async () => {
    const res = await api(server.baseUrl, 'POST', '/sessions', '{not json');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_body');
  });

  test('GET /sessions lists sessions and filters by ageBand', async () => {
    await createSession(server.baseUrl, { title: 'Street Dance', ageBand: '11-13' });
    const all = await api(server.baseUrl, 'GET', '/sessions');
    assert.equal(all.status, 200);
    assert.ok(all.body.sessions.length >= 2);

    const filtered = await api(server.baseUrl, 'GET', '/sessions?ageBand=11-13');
    assert.equal(filtered.status, 200);
    assert.ok(filtered.body.sessions.length >= 1);
    assert.ok(filtered.body.sessions.every((s: { ageBand: string }) => s.ageBand === '11-13'));
  });

  test('GET /sessions/:id returns the session with spacesLeft', async () => {
    const session = await createSession(server.baseUrl, { capacity: 8 });
    const res = await api(server.baseUrl, 'GET', `/sessions/${session.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.id, session.id);
    assert.equal(res.body.spacesLeft, 8);
  });

  test('GET /sessions/:id returns 404 for an unknown session', async () => {
    const res = await api(server.baseUrl, 'GET', '/sessions/ses_missing');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'session_not_found');
  });

  test('unknown routes return 404', async () => {
    const res = await api(server.baseUrl, 'GET', '/nowhere');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'not_found');
  });
});
