import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('sql-params: fixed SQL with ? placeholders passes, including generated placeholder lists', () => {
  const vs = check('sql-params', {
    [R]: route(`
  router.get('/x', ({ res, db, query }: any) => {
    const ids: string[] = query.ids.split(',');
    const sql = 'SELECT * FROM sessions WHERE id = ?';
    const one = db.prepare(sql).get(ids[0]);
    const many = db.prepare(\`SELECT * FROM sessions WHERE id IN (\${ids.map(() => '?').join(', ')})\`).all(...ids);
    const multi = db.prepare(
      'SELECT s.id, COUNT(b.id) AS booked FROM sessions s ' +
        'LEFT JOIN bookings b ON b.session_id = s.id WHERE s.starts_at >= ? GROUP BY s.id',
    ).all(query.from);
    const msg = \`Found \${many.length} sessions\`;
    const hint = \`Select a session from \${many.length} options, then update the booking set\`;
    void hint;
    sendJson(res, 200, { one, many, multi, msg });
  });`),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('sql-params: catches template substitution, concatenation and += building', () => {
  const vs = check('sql-params', {
    [R]: route(`
  router.get('/x', ({ res, db, params, query }: any) => {
    const a = db.prepare(\`SELECT * FROM sessions WHERE id = '\${params.id}'\`).get();
    const b = db.prepare('SELECT * FROM sessions WHERE age_band = ' + query.ageBand).all();
    const sql = \`UPDATE parents SET \${Object.keys(query).join(', ')} WHERE id = ?\`;
    db.prepare(sql).run(params.id);
    let q = 'SELECT * FROM sessions WHERE 1 = 1';
    q += ' AND capacity > ' + query.min;
    sendJson(res, 200, { a, b, rows: db.prepare(q).all() });
  });`),
  });
  const text = summary(vs);
  assert.match(text, /:11 SQL built with template substitution `\$\{params\.id\}`/);
  assert.match(text, /:12 SQL built with string concatenation of `query\.ageBand`/);
  assert.match(text, /:13 SQL built with template substitution/);
  assert.match(text, /:16 SQL built with string concatenation of `query\.min`/);
  assert.equal(vs.length, 4, text);
});
