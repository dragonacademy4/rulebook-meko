import { isAgeBand } from '../lib/age-bands.ts';
import { sendError, sendJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { log } from '../lib/log.ts';
import type { Router } from '../lib/router.ts';
import { isIsoInstant, readBody } from '../lib/validate.ts';

type SessionRow = {
  id: string;
  title: string;
  age_band: string;
  starts_at: string;
  duration_minutes: number;
  capacity: number;
  price_pence: number;
  created_at: string;
};

function toSession(row: SessionRow) {
  return {
    id: row.id,
    title: row.title,
    ageBand: row.age_band,
    startsAt: row.starts_at,
    durationMinutes: row.duration_minutes,
    capacity: row.capacity,
    pricePence: row.price_pence,
    createdAt: row.created_at,
  };
}

export function register(router: Router): void {
  router.get('/sessions', ({ res, query, db }) => {
    const rows = query.ageBand
      ? db.prepare('SELECT * FROM sessions WHERE age_band = ? ORDER BY starts_at').all(query.ageBand)
      : db.prepare('SELECT * FROM sessions ORDER BY starts_at').all();
    sendJson(res, 200, { sessions: (rows as SessionRow[]).map(toSession) });
  });

  router.get('/sessions/:id', ({ res, params, db }) => {
    const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(params.id) as SessionRow | undefined;
    if (!row) return sendError(res, 404, 'session_not_found', 'Session not found');

    const { booked } = db
      .prepare("SELECT COUNT(*) AS booked FROM bookings WHERE session_id = ? AND status IN ('confirmed', 'paid')")
      .get(row.id) as { booked: number };
    sendJson(res, 200, { ...toSession(row), spacesLeft: Math.max(row.capacity - booked, 0) });
  });

  router.post('/sessions', async ({ req, res, db }) => {
    const body = await readBody(req, {
      title: 'string',
      ageBand: 'string',
      startsAt: 'string',
      durationMinutes: 'int',
      capacity: 'int',
      pricePence: 'int',
    });
    if (!body.ok) return sendError(res, 400, 'invalid_body', body.errors.join('; '));

    const { title, ageBand, startsAt, durationMinutes, capacity, pricePence } = body.value;
    if (!isAgeBand(ageBand)) return sendError(res, 400, 'invalid_body', 'ageBand must be one of 2-4, 5-7, 8-10, 11-13');
    if (!isIsoInstant(startsAt)) return sendError(res, 400, 'invalid_body', 'startsAt must be an ISO 8601 instant such as 2026-12-05T09:00:00Z');
    if (durationMinutes <= 0) return sendError(res, 400, 'invalid_body', 'durationMinutes must be greater than 0');
    if (capacity <= 0) return sendError(res, 400, 'invalid_body', 'capacity must be greater than 0');
    if (pricePence < 0) return sendError(res, 400, 'invalid_body', 'pricePence must not be negative');

    const row: SessionRow = {
      id: newId('ses'),
      title,
      age_band: ageBand,
      starts_at: startsAt,
      duration_minutes: durationMinutes,
      capacity,
      price_pence: pricePence,
      created_at: new Date().toISOString(),
    };
    db.prepare(
      'INSERT INTO sessions (id, title, age_band, starts_at, duration_minutes, capacity, price_pence, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(row.id, row.title, row.age_band, row.starts_at, row.duration_minutes, row.capacity, row.price_pence, row.created_at);

    log.info('session.created', { sessionId: row.id, capacity, pricePence });
    sendJson(res, 201, toSession(row));
  });
}
