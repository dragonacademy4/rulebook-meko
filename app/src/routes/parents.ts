import { sendError, sendJson } from '../lib/http.ts';
import { newId } from '../lib/ids.ts';
import { log } from '../lib/log.ts';
import type { Router } from '../lib/router.ts';
import { isEmail, readBody } from '../lib/validate.ts';

type ParentRow = {
  id: string;
  first_name: string;
  email: string;
  phone: string;
  created_at: string;
};

export function register(router: Router): void {
  router.post('/parents', async ({ req, res, db }) => {
    const body = await readBody(req, { firstName: 'string', email: 'string', phone: 'string' });
    if (!body.ok) return sendError(res, 400, 'invalid_body', body.errors.join('; '));

    const { firstName, email, phone } = body.value;
    if (!isEmail(email)) return sendError(res, 400, 'invalid_body', 'email must be a valid email address');

    const row: ParentRow = { id: newId('par'), first_name: firstName, email, phone, created_at: new Date().toISOString() };
    db.prepare('INSERT INTO parents (id, first_name, email, phone, created_at) VALUES (?, ?, ?, ?, ?)').run(
      row.id,
      row.first_name,
      row.email,
      row.phone,
      row.created_at,
    );

    log.info('parent.created', { parentId: row.id });
    // Contact details are only returned by GET /parents/:id.
    sendJson(res, 201, { id: row.id, firstName: row.first_name, createdAt: row.created_at });
  });

  // The only endpoint that returns a parent's email and phone.
  router.get('/parents/:id', ({ res, params, db }) => {
    const row = db.prepare('SELECT * FROM parents WHERE id = ?').get(params.id) as ParentRow | undefined;
    if (!row) return sendError(res, 404, 'parent_not_found', 'Parent not found');
    sendJson(res, 200, { id: row.id, firstName: row.first_name, email: row.email, phone: row.phone, createdAt: row.created_at });
  });
}
