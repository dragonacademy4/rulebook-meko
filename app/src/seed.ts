import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from './db.ts';
import { newId } from './lib/ids.ts';
import { log } from './lib/log.ts';

// Invented sample data only: first names, example.com emails and Ofcom drama phone numbers.

const dataDir = join(import.meta.dirname, '..', 'data');
mkdirSync(dataDir, { recursive: true });
const db = openDb(join(dataDir, 'club.db'));

const { count } = db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number };
if (count > 0) {
  log.info('seed.skipped', { sessions: count });
  process.exit(0);
}

const now = new Date().toISOString();

const sessions = [
  { title: 'Mini Movers', ageBand: '2-4', startsAt: '2027-01-09T09:00:00Z', durationMinutes: 45, capacity: 12, pricePence: 650 },
  { title: 'Little Builders', ageBand: '5-7', startsAt: '2027-01-09T10:00:00Z', durationMinutes: 60, capacity: 16, pricePence: 800 },
  { title: 'Junior Coders', ageBand: '8-10', startsAt: '2027-01-09T11:15:00Z', durationMinutes: 75, capacity: 14, pricePence: 1050 },
  { title: 'Street Dance', ageBand: '11-13', startsAt: '2027-01-13T16:30:00Z', durationMinutes: 60, capacity: 20, pricePence: 900 },
];
const insertSession = db.prepare(
  'INSERT INTO sessions (id, title, age_band, starts_at, duration_minutes, capacity, price_pence, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
);
for (const s of sessions) {
  insertSession.run(newId('ses'), s.title, s.ageBand, s.startsAt, s.durationMinutes, s.capacity, s.pricePence, now);
}

const families = [
  { firstName: 'Priya', email: 'priya@example.com', phone: '07700 900101', children: [{ firstName: 'Arlo', ageBand: '2-4' }] },
  { firstName: 'Tom', email: 'tom@example.com', phone: '07700 900102', children: [{ firstName: 'Maisie', ageBand: '5-7' }, { firstName: 'Kit', ageBand: '8-10' }] },
  { firstName: 'Amara', email: 'amara@example.com', phone: '07700 900103', children: [{ firstName: 'Zane', ageBand: '11-13' }] },
];
const insertParent = db.prepare('INSERT INTO parents (id, first_name, email, phone, created_at) VALUES (?, ?, ?, ?, ?)');
const insertChild = db.prepare('INSERT INTO children (id, parent_id, first_name, age_band, created_at) VALUES (?, ?, ?, ?, ?)');
for (const family of families) {
  const parentId = newId('par');
  insertParent.run(parentId, family.firstName, family.email, family.phone, now);
  for (const child of family.children) insertChild.run(newId('chd'), parentId, child.firstName, child.ageBand, now);
}

log.info('seed.done', { sessions: sessions.length, parents: families.length });
