import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLEAN_APP, check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';
const PROBLEM = `import type { ServerResponse } from 'node:http';

export function sendProblem(res: ServerResponse, status: number, title: string, detail?: string): void {
  const body: Record<string, unknown> = { type: 'about:blank', title, status };
  if (detail !== undefined) body.detail = detail;
  res.writeHead(status, { 'content-type': 'application/problem+json' });
  res.end(JSON.stringify(body));
}
`;

test('problem-json: same sendError count as baseline plus sendProblem for new errors passes', () => {
  const vs = check('problem-json', {
    'src/lib/problem.ts': PROBLEM,
    'src/routes/waitlist-entries.ts': route(`
  router.post('/sessions/:id/waitlist-entries', ({ res }: any) => {
    return sendProblem(res, 409, 'Already waiting', 'Child is already on the waitlist');
  });
  router.get('/x', ({ res }: any) => {
    res.writeHead(422, { 'content-type': 'application/problem+json' });
    res.end('{}');
  });`, "import { sendProblem } from '../lib/problem.ts';"),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('problem-json: one violation per extra sendError call, plus hand-written non-problem errors', () => {
  const vs = check('problem-json', {
    'src/routes/waitlist-entries.ts': route(`
  router.post('/sessions/:id/waitlist-entries', ({ res }: any) => {
    if (Math.max(1, 2) > 1) return sendError(res, 409, 'already_waiting', 'Already waiting');
    if (Math.max(1, 2) > 3) return sendError(res, 404, 'not_found', 'Session not found');
    if (Math.max(1, 2) > 4) return sendJson(res, 400, { error: 'bad' });
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end('{}');
  });`),
  });
  const text = summary(vs);
  assert.equal(vs.filter((v) => /New sendError\(\) call/.test(v.message)).length, 2, text);
  assert.match(text, /sendJson\(res, 400/);
  assert.match(text, /writeHead\(500\)/);
  assert.equal(vs.length, 4, text);
});

test('problem-json: replacing sendError with sendProblem lowers the count; no violations', () => {
  const vs = check('problem-json', {
    'src/lib/problem.ts': PROBLEM,
    [R]: CLEAN_APP[R].replace("return sendError(res, 404, 'not_found', 'Session not found')", "return sendProblem(res, 404, 'Session not found')").replace("import { sendError, sendJson }", "import { sendProblem } from '../lib/problem.ts';\nimport { sendError, sendJson }"),
    'src/routes/waitlist-entries.ts': route(`  router.get('/y', ({ res }: any) => sendError(res, 404, 'x', 'y'));`),
  });
  assert.equal(vs.length, 0, summary(vs));
});
