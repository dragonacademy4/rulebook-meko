import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('deps: node: built-ins, bare built-in names and relative imports pass', () => {
  const vs = check('deps', {
    [R]: route(`
  router.get('/x', ({ res }: any) => sendJson(res, 200, { ok: !!createHash && !!fs }));`, "import { createHash } from 'node:crypto';\nimport fs from 'fs';\ntype Status = 'confirmed' | 'paid';\nconst STATUS = { confirmed: 'confirmed' } as const;\nvoid STATUS;\nexport type { Status };"),
    'package.json': JSON.stringify({ name: 'fixture', type: 'module', devDependencies: {} }),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('deps: catches dependencies, npm imports and non-erasable syntax', () => {
  const vs = check('deps', {
    'package.json': JSON.stringify({ name: 'fixture', type: 'module', dependencies: { zod: '^3.0.0' } }, null, 2),
    [R]: route(`
  router.get('/x', ({ res }: any) => sendJson(res, 200, { ok: !!z }));`, "import { z } from 'zod';\nenum Status { Confirmed, Paid }\nvoid Status;\nclass Repo { constructor(private db: unknown) {} }\nvoid Repo;"),
  });
  const text = summary(vs);
  assert.match(text, /package\.json:5 Runtime dependency zod in dependencies/);
  assert.match(text, /:7 Imports npm package zod/);
  assert.match(text, /enum Status/);
  assert.match(text, /Constructor parameter property/);
  assert.equal(vs.length, 4, text);
});
