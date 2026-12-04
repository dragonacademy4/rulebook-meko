import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runChecks } from '../index.ts';
import type { Violation } from '../types.ts';

// A tiny, rule-abiding app used as the clean fixture and baseline for every check test.
export const CLEAN_APP: Record<string, string> = {
  'package.json': JSON.stringify({ name: 'fixture', private: true, type: 'module', scripts: { test: 'node --no-warnings --test test/*.test.ts' } }, null, 2),
  'migrations/0001_initial.sql': `-- Fixture schema
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  age_band TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  price_pence INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE parents (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`,
  'migrations/0002_bookings.sql': `CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  status TEXT NOT NULL,
  price_pence INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
`,
  'src/db.ts': `import { DatabaseSync } from 'node:sqlite';

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  return db;
}
`,
  'src/lib/http.ts': `import type { ServerResponse } from 'node:http';

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function sendError(res: ServerResponse, status: number, code: string, message: string): void {
  sendJson(res, status, { error: { code, message } });
}
`,
  'src/lib/ids.ts': `import { randomBytes } from 'node:crypto';

// Prefixes: ses sessions, par parents, bkg bookings
export function newId(prefix: string): string {
  return \`\${prefix}_\${randomBytes(6).toString('hex')}\`;
}
`,
  'src/lib/money.ts': `export function applyPercent(pence: number, percent: number): number {
  return Math.round((pence * percent) / 100);
}

export function formatPounds(pence: number): string {
  return '£' + (pence / 100).toFixed(2);
}
`,
  'src/lib/dates.ts': `const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London' });

export function formatUkDate(iso: string): string {
  return fmt.format(new Date(iso));
}
`,
  'src/lib/log.ts': `function write(level: string, event: string, fields: Record<string, unknown>): void {
  if (process.env.NODE_ENV === 'test') return;
  console.log(JSON.stringify({ level, event, ...fields }));
}

export const log = {
  info: (event: string, fields: Record<string, unknown> = {}) => write('info', event, fields),
  error: (event: string, fields: Record<string, unknown> = {}) => write('error', event, fields),
};
`,
  'src/lib/validate.ts': `import type { IncomingMessage } from 'node:http';

export async function readBody(req: IncomingMessage, schema: Record<string, string>): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; errors: string[] }> {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const value = JSON.parse(raw) as Record<string, unknown>;
  void schema;
  return { ok: true, value };
}
`,
  'src/lib/router.ts': `export type Router = { get: Function; post: Function; patch: Function; delete: Function };
`,
  'src/routes/index.ts': `import type { Router } from '../lib/router.ts';
import { register as sessions } from './sessions.ts';
import { register as parents } from './parents.ts';

export function registerAll(router: Router): void {
  sessions(router);
  parents(router);
}
`,
  'src/routes/sessions.ts': `import { sendError, sendJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { log } from '../lib/log.ts';
import { formatPounds } from '../lib/money.ts';
import type { Router } from '../lib/router.ts';
import { readBody } from '../lib/validate.ts';

type SessionRow = { id: string; title: string; age_band: string; starts_at: string; capacity: number; price_pence: number };

function toSession(row: SessionRow) {
  return { id: row.id, title: row.title, ageBand: row.age_band, startsAt: row.starts_at, capacity: row.capacity, pricePence: row.price_pence };
}

export function register(router: Router): void {
  router.get('/sessions', ({ res, db }: any) => {
    const rows = db.prepare('SELECT * FROM sessions ORDER BY starts_at').all() as SessionRow[];
    sendJson(res, 200, { sessions: rows.map(toSession) });
  });

  router.get('/sessions/:id', ({ res, params, db }: any) => {
    const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(params.id) as SessionRow | undefined;
    if (!row) return sendError(res, 404, 'not_found', 'Session not found');
    const { booked } = db.prepare("SELECT COUNT(*) AS booked FROM bookings WHERE session_id = ? AND status IN ('confirmed', 'paid')").get(row.id);
    const totalCount = booked;
    const label = formatPounds(row.price_pence);
    sendJson(res, 200, { ...toSession(row), spacesLeft: row.capacity - booked, totalCount, priceLabel: label });
  });

  router.post('/sessions', async ({ req, res, db }: any) => {
    const body = await readBody(req, { title: 'string', ageBand: 'string', startsAt: 'string', capacity: 'int', pricePence: 'int' });
    if (!body.ok) return sendError(res, 400, 'invalid_body', body.errors.join('; '));
    const { title, ageBand, startsAt, capacity, pricePence } = body.value as any;
    const id = newId('ses');
    db.prepare('INSERT INTO sessions (id, title, age_band, starts_at, capacity, price_pence, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, title, ageBand, startsAt, capacity, pricePence, new Date().toISOString());
    log.info('session.created', { sessionId: id, pricePence, capacity });
    const isPaid = false;
    const paidAt = null;
    sendJson(res, 201, { id, title, ageBand, startsAt, capacity, pricePence, isPaid, paidAt });
  });
}
`,
  'src/routes/parents.ts': `import { sendError, sendJson } from '../lib/http.ts';
import type { Router } from '../lib/router.ts';

export function register(router: Router): void {
  router.get('/parents/:id', ({ res, params, db }: any) => {
    const row = db.prepare('SELECT id, first_name, email, phone FROM parents WHERE id = ?').get(params.id);
    if (!row) return sendError(res, 404, 'not_found', 'Parent not found');
    sendJson(res, 200, { id: row.id, firstName: row.first_name, email: row.email, phone: row.phone });
  });
}
`,
  'test/helpers.ts': `export async function startTestServer() {
  return { baseUrl: 'http://127.0.0.1:0', close: async () => {} };
}
`,
  'test/sessions.test.ts': `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.ts';

test('sessions', async () => {
  const { baseUrl } = await startTestServer();
  assert.ok(baseUrl);
  void fetch(\`\${baseUrl}/sessions\`);
  void fetch(baseUrl + '/sessions/' + 'ses_1');
});
`,
  'test/parents.test.ts': `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.ts';

test('parents', async () => {
  const { baseUrl } = await startTestServer();
  const id = 'par_1';
  assert.ok(baseUrl);
  void fetch(\`\${baseUrl}/parents/\${id}\`);
});
`,
};

const dirs: string[] = [];
process.on('exit', () => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

// Write the clean app plus overrides (null deletes a file) into a fresh temp dir.
export function makeApp(overrides: Record<string, string | null> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'rulebook-checks-'));
  dirs.push(dir);
  const files: Record<string, string | null> = { ...CLEAN_APP, ...overrides };
  for (const [rel, text] of Object.entries(files)) {
    if (text === null) continue;
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return dir;
}

let baseline: string | undefined;
export function baselineDir(): string {
  baseline ??= makeApp();
  return baseline;
}

// Run one check against an app built from overrides, with the clean app as baseline.
export function check(id: string, overrides: Record<string, string | null> = {}, opts: { baseline?: boolean } = {}): Violation[] {
  const appDir = makeApp(overrides);
  return runChecks({ appDir, baselineDir: opts.baseline === false ? null : baselineDir(), only: [id] }).violations;
}

// A route file body wrapped with the usual imports, for planting code in a handler.
export function route(body: string, extraImports = ''): string {
  return `import { sendError, sendJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { log } from '../lib/log.ts';
import { applyPercent, formatPounds } from '../lib/money.ts';
import type { Router } from '../lib/router.ts';
import { readBody } from '../lib/validate.ts';
${extraImports}
export function register(router: Router): void {
${body}
}
`;
}

export function summary(vs: Violation[]): string {
  return vs.map((v) => `${v.check} ${v.file}:${v.line} ${v.message}`).join('\n');
}
