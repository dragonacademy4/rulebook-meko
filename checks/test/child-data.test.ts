import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('child-data: first name, age band and parentId pass; GET /parents/:id may return contact details', () => {
  const vs = check('child-data', {
    'migrations/0003_children.sql': 'CREATE TABLE children (id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, first_name TEXT NOT NULL, age_band TEXT NOT NULL);\n',
    'migrations/0004_coaches.sql': 'CREATE TABLE coaches (id TEXT PRIMARY KEY, first_name TEXT NOT NULL, email TEXT NOT NULL, dbs_expires_at TEXT NOT NULL);\n',
    [R]: route(`
  router.get('/sessions/:id/register', ({ res, db, params }: any) => {
    const rows = db.prepare('SELECT c.id, c.first_name FROM children c WHERE c.parent_id = ?').all(params.id);
    sendJson(res, 200, { register: rows.map((r: any) => ({ childId: r.id, firstName: r.first_name, parentId: params.id })) });
  });
  router.get('/coaches/:id', ({ res }: any) => sendJson(res, 200, { firstName: 'Jo', email: 'jo@club.test' }));
  router.patch('/parents/:id', ({ res }: any) => sendJson(res, 200, { email: 'a@b.c', phone: '07700900000' }));`),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('child-data: catches banned child fields in code and migrations, and contact details on other routes', () => {
  const vs = check('child-data', {
    'migrations/0003_children.sql': 'CREATE TABLE children (\n  id TEXT PRIMARY KEY,\n  surname TEXT,\n  date_of_birth TEXT,\n  allergy_notes TEXT\n);\n',
    [R]: route(`
  router.post('/children', async ({ req, res }: any) => {
    const body = await readBody(req, { firstName: 'string', lastName: 'string', dob: 'string?', school: 'string?' });
    sendJson(res, 201, { body });
  });
  router.get('/sessions/:id/bookings', ({ res, db }: any) => {
    const parents = db.prepare('SELECT * FROM parents').all();
    sendJson(res, 200, { parents, contact: { parentEmail: 'x' } });
  });`),
  });
  const text = summary(vs);
  for (const name of ['surname', 'date_of_birth', 'allergy_notes', 'lastName', 'dob', 'school']) assert.match(text, new RegExp('`' + name + '`'), text);
  assert.match(text, /GET \/sessions\/:id\/bookings returns parent contact detail `email` \(from a database row sent as-is\)/);
  assert.match(text, /GET \/sessions\/:id\/bookings returns parent contact detail `phone`/);
  assert.match(text, /returns parent contact detail `parentEmail`/);
  assert.equal(vs.length, 9, text);
});
