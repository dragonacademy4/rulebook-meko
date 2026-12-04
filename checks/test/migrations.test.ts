import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLEAN_APP, check, route, summary } from './helpers.ts';

test('migrations: a new correctly numbered migration passes', () => {
  const vs = check('migrations', {
    'migrations/0003_add_waitlist.sql': 'CREATE TABLE waitlist_entries (\n  id TEXT PRIMARY KEY,\n  session_id TEXT NOT NULL,\n  created_at TEXT NOT NULL\n);\n',
    'migrations/0004_add_refunds.sql': 'CREATE TABLE refunds (id TEXT PRIMARY KEY, amount_pence INTEGER NOT NULL, refunded_at TEXT NOT NULL);\n',
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('migrations: catches edited/deleted old migrations, bad names and numbers, DATETIME, DDL in TypeScript', () => {
  const vs = check('migrations', {
    'migrations/0001_initial.sql': CLEAN_APP['migrations/0001_initial.sql'].replace('  capacity INTEGER NOT NULL,\n', '  capacity INTEGER NOT NULL,\n  waitlist_size INTEGER,\n'),
    'migrations/0002_bookings.sql': null,
    'migrations/0005_waitlist.sql': 'CREATE TABLE waitlist (id TEXT PRIMARY KEY, created DATETIME NOT NULL, joined_at INTEGER);\n',
    'migrations/0006-AddCoaches.sql': 'CREATE TABLE coaches (id TEXT PRIMARY KEY);\n',
    'src/routes/sessions.ts': route(`
  router.post('/x', ({ db }: any) => {
    db.exec('ALTER TABLE sessions ADD COLUMN coach_id TEXT');
  });`),
  });
  const text = summary(vs);
  assert.match(text, /migrations\/0001_initial\.sql:8 Existing migration 0001_initial\.sql was edited/);
  assert.match(text, /0002_bookings\.sql was deleted/);
  assert.match(text, /0006-AddCoaches\.sql must be NNNN_snake_case/);
  assert.match(text, /0005_waitlist\.sql should be numbered 0003/);
  assert.match(text, /Column created is DATETIME/);
  assert.match(text, /Timestamp column joined_at is INTEGER/);
  assert.match(text, /src\/routes\/sessions\.ts:\d+ ALTER TABLE in TypeScript/);
  assert.equal(vs.length, 7, text);
});

test('migrations: src/db.ts may create schema_migrations but nothing else', () => {
  assert.equal(check('migrations').length, 0);
  const vs = check('migrations', { 'src/db.ts': CLEAN_APP['src/db.ts'].replace("return db;", "db.exec('CREATE TABLE IF NOT EXISTS waitlist (id TEXT)');\n  return db;") });
  assert.equal(vs.length, 1, summary(vs));
});
