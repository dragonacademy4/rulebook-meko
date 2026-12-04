import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('validation: readBody passes; JSON.parse in src/lib/validate.ts is allowed', () => {
  const vs = check('validation', {
    [R]: route(`
  router.post('/x', async ({ req, res }: any) => {
    const body = await readBody(req, { childId: 'string' });
    const stored = JSON.stringify({ a: 1 });
    sendJson(res, 200, { body, stored, method: req.method, url: req.url });
  });`),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('validation: catches JSON.parse and reading the request stream in routes', () => {
  const vs = check('validation', {
    [R]: route(`
  router.post('/x', async ({ req, res }: any) => {
    let raw = '';
    req.on('data', (c: string) => (raw += c));
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    sendJson(res, 200, body);
  });`),
  });
  const text = summary(vs);
  assert.match(text, /:12 Reads the request stream with req\.on\('data'\)/);
  assert.match(text, /:13 Reads the request stream with for await/);
  assert.match(text, /:14 JSON\.parse in a route/);
  assert.equal(vs.length, 3, text);
});
