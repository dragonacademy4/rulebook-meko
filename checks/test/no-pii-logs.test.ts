import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('no-pii-logs: IDs, counts and status codes pass; console inside src/lib/log.ts is allowed', () => {
  const vs = check('no-pii-logs', {
    [R]: route(`
  router.patch('/parents/:id', ({ res, params }: any) => {
    const parent = { id: params.id, email: 'a@b.c' };
    log.info('parent.contact_updated', { parentId: parent.id, emailChanged: true, phoneChanged: parent.email !== 'x', emailUpdated: parent.email !== undefined && parent.email !== 'y', fields: ['email', 'phone'], count: 2 });
    try { throw new Error('x'); } catch (err) { log.error('parent.failed', { parentId: params.id, error: err instanceof Error ? err.name : 'unknown' }); }
    sendJson(res, 200, { id: parent.id });
  });`),
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('no-pii-logs: catches console and personal data in log fields', () => {
  const vs = check('no-pii-logs', {
    [R]: route(`
  router.patch('/parents/:id', ({ res, params }: any) => {
    const parent = { id: params.id, email: 'a@b.c', first_name: 'Sam' };
    const email = parent.email;
    console.log('updated', params.id);
    log.info('parent.updated', { parentId: parent.id, email });
    log.info('parent.updated', { who: parent.email });
    log.info('parent.updated', { childName: 'Ava' });
    log.info('parent.updated', parent);
    log.info(\`parent.\${parent.first_name}\`, {});
    sendJson(res, 200, { id: parent.id });
  });`),
  });
  const text = summary(vs);
  assert.equal(vs.length, 6, text);
  assert.match(text, /console\.log/);
  assert.match(text, /key `email`/);
  assert.match(text, /`parent\.email`/);
  assert.match(text, /key `childName`/);
  assert.match(text, /`parent`\)/);
  assert.match(text, /`parent\.first_name`/);
});
