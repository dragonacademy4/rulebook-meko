import { isAgeBand } from '../lib/age-bands.ts';
import { sendError, sendJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { log } from '../lib/log.ts';
import type { Router } from '../lib/router.ts';
import { readBody } from '../lib/validate.ts';

// We store a child's first name and age band only.
type ChildRow = {
  id: string;
  parent_id: string;
  first_name: string;
  age_band: string;
  created_at: string;
};

function toChild(row: ChildRow) {
  return { id: row.id, parentId: row.parent_id, firstName: row.first_name, ageBand: row.age_band, createdAt: row.created_at };
}

export function register(router: Router): void {
  router.post('/parents/:id/children', async ({ req, res, params, db }) => {
    const parent = db.prepare('SELECT id FROM parents WHERE id = ?').get(params.id);
    if (!parent) return sendError(res, 404, 'parent_not_found', 'Parent not found');

    const body = await readBody(req, { firstName: 'string', ageBand: 'string' });
    if (!body.ok) return sendError(res, 400, 'invalid_body', body.errors.join('; '));

    const { firstName, ageBand } = body.value;
    if (!isAgeBand(ageBand)) return sendError(res, 400, 'invalid_body', 'ageBand must be one of 2-4, 5-7, 8-10, 11-13');

    const row: ChildRow = { id: newId('chd'), parent_id: params.id, first_name: firstName, age_band: ageBand, created_at: new Date().toISOString() };
    db.prepare('INSERT INTO children (id, parent_id, first_name, age_band, created_at) VALUES (?, ?, ?, ?, ?)').run(
      row.id,
      row.parent_id,
      row.first_name,
      row.age_band,
      row.created_at,
    );

    log.info('child.created', { childId: row.id, parentId: row.parent_id });
    sendJson(res, 201, toChild(row));
  });

  router.get('/parents/:id/children', ({ res, params, db }) => {
    const parent = db.prepare('SELECT id FROM parents WHERE id = ?').get(params.id);
    if (!parent) return sendError(res, 404, 'parent_not_found', 'Parent not found');

    const rows = db.prepare('SELECT * FROM children WHERE parent_id = ? ORDER BY created_at, id').all(params.id) as ChildRow[];
    sendJson(res, 200, { children: rows.map(toChild) });
  });
}
