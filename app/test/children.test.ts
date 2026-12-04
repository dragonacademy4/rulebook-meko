import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { api, createChild, createParent, startTestServer, type TestServer } from './helpers.ts';

describe('children', () => {
  let server: TestServer;
  before(async () => {
    server = await startTestServer();
  });
  after(() => server.close());

  test('POST /parents/:id/children adds a child', async () => {
    const parent = await createParent(server.baseUrl);
    const res = await api(server.baseUrl, 'POST', `/parents/${parent.id}/children`, { firstName: 'Maisie', ageBand: '5-7' });
    assert.equal(res.status, 201);
    assert.match(res.body.id, /^chd_[0-9a-z]{12}$/);
    assert.deepEqual(Object.keys(res.body).sort(), ['ageBand', 'createdAt', 'firstName', 'id', 'parentId']);
    assert.equal(res.body.parentId, parent.id);
  });

  test('POST /parents/:id/children rejects a bad age band', async () => {
    const parent = await createParent(server.baseUrl);
    const res = await api(server.baseUrl, 'POST', `/parents/${parent.id}/children`, { firstName: 'Maisie', ageBand: 'teen' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_body');
  });

  test('POST /parents/:id/children returns 404 for an unknown parent', async () => {
    const res = await api(server.baseUrl, 'POST', '/parents/par_missing/children', { firstName: 'Maisie', ageBand: '5-7' });
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'parent_not_found');
  });

  test('GET /parents/:id/children lists the children', async () => {
    const parent = await createParent(server.baseUrl);
    await createChild(server.baseUrl, parent.id, '2-4');
    await createChild(server.baseUrl, parent.id, '8-10');
    const res = await api(server.baseUrl, 'GET', `/parents/${parent.id}/children`);
    assert.equal(res.status, 200);
    assert.equal(res.body.children.length, 2);
  });

  test('GET /parents/:id/children returns 404 for an unknown parent', async () => {
    const res = await api(server.baseUrl, 'GET', '/parents/par_missing/children');
    assert.equal(res.status, 404);
  });
});
