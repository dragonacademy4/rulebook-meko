import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { lineOf, stringShape, walk } from '../lib/ast.ts';
import { importsOf, packageName } from '../lib/imports.ts';
import { routeRegistration } from '../lib/responses.ts';
import type { AppFiles } from '../lib/context.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R06: every route file has a test file, new endpoints are exercised by a test, node:test only, suite passes.

const BANNED_TEST_LIBS = new Set(['jest', '@jest/globals', 'vitest', 'mocha', 'chai', 'jasmine', 'ava', 'tap', 'supertest', 'sinon']);
export const TEST_TIMEOUT_MS = 180_000;

interface Endpoint {
  method: string;
  path: string;
  file: string;
  line: number;
}

function endpoints(app: AppFiles): Endpoint[] {
  const out: Endpoint[] = [];
  for (const rel of app.list('src/routes', '.ts')) {
    walk(app.sourceFile(rel), (n) => {
      if (ts.isCallExpression(n)) {
        const r = routeRegistration(n);
        if (r) out.push({ ...r, file: rel, line: lineOf(n) });
      }
    });
  }
  return out;
}

const DYN = '\u0000';

// URL-ish strings in test files with dynamic parts marked.
function testUrls(app: AppFiles): string[] {
  const urls: string[] = [];
  for (const rel of app.list('test', '.ts')) {
    walk(app.sourceFile(rel), (n) => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n) || (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && !(ts.isBinaryExpression(n.parent) && n.parent.operatorToken.kind === ts.SyntaxKind.PlusToken))) {
        const s = stringShape(n as ts.Expression, DYN);
        if (s && s.includes('/')) urls.push(s);
        if (!ts.isStringLiteral(n)) return false;
      }
    });
  }
  return urls;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pathRegex(path: string): RegExp {
  const body = path
    .split('/')
    .map((seg) => (seg.startsWith(':') ? `[^/${DYN}?]+|${DYN}` : escapeRe(seg)))
    .map((seg) => `(?:${seg})`)
    .join('/');
  return new RegExp(`(?:^|${DYN}|https?://[^/]+)${body}/?(?:[?#].*|${DYN})?$`);
}

export const tests: Check = {
  id: 'tests',
  rule: 'R06',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    const app = ctx.app;

    // Every src/routes/<name>.ts (except the index) has test/<name>.test.ts.
    const untestedFiles = new Set<string>();
    for (const rel of app.list('src/routes', '.ts')) {
      const name = rel.slice('src/routes/'.length, -'.ts'.length);
      if (name === 'index' || name.includes('/')) continue;
      if (!app.exists(`test/${name}.test.ts`)) {
        untestedFiles.add(rel);
        out.push({ file: rel, line: 1, message: `Route file ${rel} has no test/${name}.test.ts. Add one using node:test, node:assert/strict and startTestServer() from test/helpers.ts, covering the happy path and an error path (R06).` });
      }
    }

    // New endpoints (vs baseline) must be called from at least one test.
    // (Endpoints in a route file with no test file at all are already covered by the violation above.)
    const baseKeys = new Set(ctx.baseline ? endpoints(ctx.baseline).map((e) => `${e.method} ${e.path}`) : []);
    const urls = testUrls(app);
    for (const ep of endpoints(app)) {
      if (baseKeys.has(`${ep.method} ${ep.path}`) || untestedFiles.has(ep.file)) continue;
      const re = pathRegex(ep.path);
      if (!urls.some((u) => re.test(u))) {
        out.push({ file: ep.file, line: ep.line, message: `Endpoint ${ep.method.toUpperCase()} ${ep.path} is not called by any test. Add happy-path and error-path tests in test/ (R06).` });
      }
    }

    // node:test and node:assert/strict only.
    for (const rel of app.list('test', '.ts')) {
      for (const imp of importsOf(app.sourceFile(rel))) {
        const pkg = packageName(imp.specifier);
        if (BANNED_TEST_LIBS.has(pkg)) {
          out.push({ file: rel, line: lineOf(imp.node), message: `Test imports ${imp.specifier}. Tests use node:test and node:assert/strict only (R06).` });
        } else if (imp.specifier === 'node:assert' || imp.specifier === 'assert') {
          out.push({ file: rel, line: lineOf(imp.node), message: `Test imports ${imp.specifier}. Use node:assert/strict (R06).` });
        }
      }
    }

    if (ctx.runTests) {
      const result = runSuite(ctx.appDir);
      ctx.testsPassed = result.passed;
      if (!result.passed) out.push({ file: 'test/', line: 0, message: `Test suite failed: ${result.summary}. \`npm test\` must pass before a change is done (R06).` });
    }
    return out;
  },
};

export function runSuite(appDir: string): { passed: boolean; summary: string } {
  // Drop NODE_TEST_CONTEXT so a suite started from inside another node --test run reports normally.
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test' };
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', 'test/*.test.ts'], {
    cwd: appDir,
    encoding: 'utf8',
    timeout: TEST_TIMEOUT_MS,
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) {
    const timedOut = (res.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
    return { passed: false, summary: timedOut ? `timed out after ${TEST_TIMEOUT_MS / 1000}s` : res.error.message };
  }
  const output = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  const fail = /^# fail (\d+)/m.exec(output);
  const pass = /^# pass (\d+)/m.exec(output);
  if (res.status === 0) return { passed: true, summary: `${pass?.[1] ?? '?'} passed` };
  const failed = [...output.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1]).slice(0, 3);
  const detail = fail ? `${fail[1]} failing` : `exit code ${res.status ?? res.signal}`;
  return { passed: false, summary: failed.length ? `${detail} (${failed.join('; ')})` : detail };
}
