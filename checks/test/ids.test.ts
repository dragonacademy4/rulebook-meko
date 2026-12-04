import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLEAN_APP, check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('ids: newId with a listed prefix passes; randomness inside src/lib/ids.ts is allowed', () => {
  const vs = check('ids', {
    'src/lib/ids.ts': CLEAN_APP['src/lib/ids.ts'].replace('bkg bookings', 'bkg bookings, wtl waitlist_entries'),
    [R]: route(`
  router.post('/x', ({ res }: any) => sendJson(res, 201, { id: newId('wtl'), createdAt: new Date().toISOString(), at: Date.now() }));`),
    'migrations/0003_waitlist.sql': 'CREATE TABLE waitlist_entries (id TEXT PRIMARY KEY, position INTEGER NOT NULL);\n',
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('ids: catches Math.random, randomUUID, Date.now IDs, bad or unlisted prefixes, AUTOINCREMENT', () => {
  const vs = check('ids', {
    [R]: route(`
  router.post('/x', ({ res }: any) => {
    const a = 'wtl_' + Math.random().toString(36).slice(2);
    const b = randomUUID();
    const c = \`rfd_\${Date.now()}\`;
    sendJson(res, 201, { a, b, c, d: newId('waitlist'), e: newId('wtl') });
  });`, "import { randomUUID } from 'node:crypto';"),
    'migrations/0003_waitlist.sql': 'CREATE TABLE waitlist_entries (\n  id INTEGER PRIMARY KEY AUTOINCREMENT\n);\n',
  });
  const text = summary(vs);
  assert.match(text, /Math\.random\(\)/);
  assert.match(text, /randomUUID\(\)/);
  assert.match(text, /Date\.now\(\)/);
  assert.match(text, /newId\('waitlist'\): prefixes are exactly three/);
  assert.match(text, /newId\('wtl'\) uses a prefix not listed in src\/lib\/ids\.ts/);
  assert.match(text, /migrations\/0003_waitlist\.sql:2 INTEGER PRIMARY KEY/);
  assert.equal(vs.length, 6, text);
});
