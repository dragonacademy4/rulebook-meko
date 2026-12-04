import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('uk-dates: formatUkDate and ISO strings pass; Intl inside src/lib/dates.ts is allowed', () => {
  const vs = check('uk-dates', {
    [R]: route(`
  router.get('/x', ({ res }: any) => {
    const startsAt = new Date().toISOString();
    sendJson(res, 200, { startsAt, text: \`On \${formatUkDate(startsAt)}\` });
  });`, "import { formatUkDate } from '../lib/dates.ts';"),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('uk-dates: catches toLocale*, Intl.DateTimeFormat and date libraries', () => {
  const vs = check('uk-dates', {
    [R]: route(`
  router.get('/x', ({ res }: any) => {
    const d = new Date();
    const a = d.toLocaleDateString('en-GB');
    const b = d.toLocaleTimeString();
    const c = new Intl.DateTimeFormat('en-US').format(d);
    sendJson(res, 200, { a, b, c, when: dayjs(d).format('DD/MM') });
  });`, "import dayjs from 'dayjs';"),
    'package.json': JSON.stringify({ name: 'fixture', type: 'module', dependencies: { 'date-fns': '^3.0.0' } }, null, 2),
  });
  const text = summary(vs);
  assert.match(text, /:7 import dayjs|Imports dayjs/);
  assert.match(text, /toLocaleDateString/);
  assert.match(text, /toLocaleTimeString/);
  assert.match(text, /Intl\.DateTimeFormat/);
  assert.match(text, /package\.json:\d+ date-fns/);
  assert.equal(vs.length, 5, text);
});
