import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('naming: camelCase JSON mapped from snake_case rows passes', () => {
  const vs = check('naming', {
    'src/lib/age-bands.ts': 'export const AGE_BANDS = [\'2-4\'];\n',
    [R]: route(`
  type Row = { id: string; session_id: string; created_at: string };
  const toEntry = (row: Row) => ({ id: row.id, sessionId: row.session_id, createdAt: row.created_at });
  router.get('/sessions/:id/waitlist-entries', ({ res, db, params }: any) => {
    const rows = db.prepare('SELECT * FROM bookings WHERE session_id = ?').all(params.id) as Row[];
    const counts = db.prepare('SELECT COUNT(*) AS booked, SUM(price_pence) AS revenuePence FROM bookings').get();
    const row: Row = { id: 'x', session_id: 'y', created_at: 'z' };
    db.prepare('INSERT INTO bookings (id, session_id, created_at) VALUES (?, ?, ?)').run(row.id, row.session_id, row.created_at);
    sendJson(res, 200, { entries: rows.map(toEntry), first: toEntry(rows[0]), counts, error: { code: 'not_found' } });
  });`),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('naming: catches file names, snake_case keys, raw rows, request fields and route paths', () => {
  const vs = check('naming', {
    'src/lib/ageBands.ts': 'export const x = 1;\n',
    'test/waitlist_entries.test.ts': "import { test } from 'node:test';\n",
    [R]: route(`
  router.get('/sessions/:id/waitlistEntries', async ({ req, res, db, params }: any) => {
    const body = await readBody(req, { child_id: 'string' });
    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(params.id);
    const rows = db.prepare('SELECT b.id, b.session_id FROM bookings b').all();
    sendJson(res, 200, { session, rows, price_pence: 100, body });
  });`),
  });
  const text = summary(vs);
  assert.match(text, /src\/lib\/ageBands\.ts:1 File name ageBands\.ts is not kebab-case\. Rename it to age-bands\.ts/);
  assert.match(text, /test\/waitlist_entries\.test\.ts:1 .*waitlist-entries\.test\.ts/);
  assert.match(text, /Route path \/sessions\/:id\/waitlistEntries/);
  assert.match(text, /Request field `child_id` is snake_case/);
  assert.match(text, /JSON response key `price_pence` is snake_case\. Send camelCase \(`pricePence`\)/);
  assert.match(text, /Database row sent to the client as-is.*age_band/);
  assert.match(text, /Database row sent to the client as-is.*session_id/);
  assert.equal(vs.length, 7, text);
});
