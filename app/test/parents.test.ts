import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { api, createParent, startTestServer, type TestServer } from './helpers.ts';

describe('parents', () => {
  let server: TestServer;
  before(async () => {
    server = await startTestServer();
  });
  after(() => server.close());

  test('POST /parents creates a parent without echoing contact details', async () => {
    const res = await api(server.baseUrl, 'POST', '/parents', { firstName: 'Tom', email: 'tom@example.com', phone: '07700 900102' });
    assert.equal(res.status, 201);
    assert.match(res.body.id, /^par_[0-9a-z]{12}$/);
    assert.equal(res.body.firstName, 'Tom');
    assert.equal(res.body.email, undefined);
    assert.equal(res.body.phone, undefined);
  });

  test('POST /parents rejects a missing field and a bad email', async () => {
    const missing = await api(server.baseUrl, 'POST', '/parents', { firstName: 'Tom' });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'invalid_body');

    const badEmail = await api(server.baseUrl, 'POST', '/parents', { firstName: 'Tom', email: 'not-an-email', phone: '07700 900102' });
    assert.equal(badEmail.status, 400);
  });

  test('GET /parents/:id returns contact details', async () => {
    const parent = await createParent(server.baseUrl);
    const res = await api(server.baseUrl, 'GET', `/parents/${parent.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.firstName, 'Priya');
    assert.equal(res.body.email, 'priya@example.com');
    assert.equal(res.body.phone, '07700 900101');
  });

  test('GET /parents/:id returns 404 for an unknown parent', async () => {
    const res = await api(server.baseUrl, 'GET', '/parents/par_missing');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'parent_not_found');
  });
});
