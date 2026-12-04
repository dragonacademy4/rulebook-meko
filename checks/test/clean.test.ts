import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChecks } from '../index.ts';
import { RULE_KEYS } from '../types.ts';
import { baselineDir, makeApp, summary } from './helpers.ts';

test('clean fixture has zero violations with and without a baseline', () => {
  const appDir = makeApp();
  for (const base of [baselineDir(), null]) {
    const r = runChecks({ appDir, baselineDir: base });
    assert.equal(r.total, 0, summary(r.violations));
    assert.deepEqual(Object.keys(r.counts), [...RULE_KEYS]);
    assert.equal(r.testsPassed, null);
  }
});

test('result shape: every rule key present, total matches, deterministic order', () => {
  const appDir = makeApp({ 'src/routes/sessions.ts': "console.log('x');\nconst price = 12.5;\n" + 'export function register(): void {}\n' });
  const a = runChecks({ appDir, baselineDir: baselineDir() });
  const b = runChecks({ appDir, baselineDir: baselineDir() });
  assert.deepEqual(a, b);
  assert.equal(a.total, a.violations.length);
  assert.equal(a.total, Object.values(a.counts).reduce((s, n) => s + n, 0));
  for (const v of a.violations) {
    assert.deepEqual(Object.keys(v), ['rule', 'check', 'file', 'line', 'message']);
    assert.ok(v.message.length > 20);
  }
  assert.ok(a.counts.R01 >= 1 && a.counts.R03 >= 1);
});
