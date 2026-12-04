import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChecks } from '../index.ts';
import { CLEAN_APP, baselineDir, check, makeApp, route, summary } from './helpers.ts';

const WAITLIST_ROUTE = route(`
  router.post('/sessions/:id/waitlist-entries', ({ res }: any) => sendJson(res, 201, { ok: true }));
  router.get('/sessions/:id/waitlist-entries', ({ res }: any) => sendJson(res, 200, { entries: [] }));`);

test('tests: new route file with a test that calls each new endpoint passes', () => {
  const vs = check('tests', {
    'src/routes/waitlist-entries.ts': WAITLIST_ROUTE,
    'test/waitlist-entries.test.ts': `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.ts';
test('waitlist', async () => {
  const { baseUrl } = await startTestServer();
  const sessionId = 'ses_1';
  await fetch(\`\${baseUrl}/sessions/\${sessionId}/waitlist-entries\`, { method: 'POST' });
  assert.ok(baseUrl);
});
`,
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('tests: catches route file without test, untested endpoint, and non-node test libraries', () => {
  const vs = check('tests', {
    'src/routes/waitlist-entries.ts': WAITLIST_ROUTE,
    'src/routes/sessions.ts': CLEAN_APP['src/routes/sessions.ts'].replace("router.post('/sessions'", "router.post('/sessions/:id/cancel', () => {});\n  router.post('/sessions'"),
    'test/parents.test.ts': CLEAN_APP['test/parents.test.ts'].replace("import assert from 'node:assert/strict';", "import { expect } from 'vitest';\nimport assert from 'node:assert';"),
  });
  const text = summary(vs);
  assert.match(text, /src\/routes\/waitlist-entries\.ts:1 Route file .* has no test\/waitlist-entries\.test\.ts/);
  assert.match(text, /Endpoint POST \/sessions\/:id\/cancel is not called by any test/);
  // Endpoints in a route file with no test file are covered by the single missing-file violation.
  assert.doesNotMatch(text, /Endpoint POST \/sessions\/:id\/waitlist-entries/);
  assert.match(text, /test\/parents\.test\.ts:1 Test imports vitest/);
  assert.match(text, /test\/parents\.test\.ts:2 Test imports node:assert\. Use node:assert\/strict/);
  assert.equal(vs.length, 4, text);
});

test('tests: --run-tests reports pass and failure', () => {
  const passing = makeApp({ 'test/ok.test.ts': "import { test } from 'node:test';\ntest('ok', () => {});\n" });
  // The fixture tests call fetch on a fake URL without awaiting; replace them with trivial ones.
  const files = { 'test/sessions.test.ts': "import { test } from 'node:test';\ntest('s', () => {});\n", 'test/parents.test.ts': "import { test } from 'node:test';\ntest('p', () => {});\n" };
  const ok = runChecks({ appDir: makeApp(files), baselineDir: baselineDir(), runTests: true, only: ['tests'] });
  assert.equal(ok.testsPassed, true, summary(ok.violations));
  assert.equal(ok.total, 0);
  const bad = runChecks({ appDir: makeApp({ ...files, 'test/parents.test.ts': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('fails', () => { assert.equal(1, 2); });\n" }), baselineDir: baselineDir(), runTests: true, only: ['tests'] });
  assert.equal(bad.testsPassed, false);
  assert.equal(bad.total, 1);
  assert.match(bad.violations[0].message, /Test suite failed: 1 failing/);
  void passing;
});
