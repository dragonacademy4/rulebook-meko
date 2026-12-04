import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, route, summary } from './helpers.ts';

const R = 'src/routes/sessions.ts';

test('money-pence: clean idiomatic money code passes', () => {
  const vs = check('money-pence', {
    [R]: route(`
  router.post('/bookings/:id/refunds', async ({ req, res, params, db }: any) => {
    const body = await readBody(req, { amountPence: 'int', reason: 'string' });
    if (!body.ok) return sendError(res, 400, 'invalid_body', 'bad');
    const { amountPence, reason } = body.value as any;
    const booking = db.prepare('SELECT price_pence, status FROM bookings WHERE id = ?').get(params.id);
    const { refundedPence } = db.prepare('SELECT COALESCE(SUM(amount_pence), 0) AS refundedPence FROM refunds WHERE booking_id = ?').get(params.id);
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM refunds').get();
    const refund = { id: newId('ses'), bookingId: params.id, amountPence, reason };
    const refunds = db.prepare('SELECT * FROM refunds').all();
    const totalCount = refunds.length;
    const halfPence = applyPercent(booking.price_pence, 50);
    const discountPercent = 10;
    const SIBLING_DISCOUNT = 10;
    const hasDiscount = discountPercent > 0;
    const isPaid = booking.status === 'paid';
    const paidAt = new Date().toISOString();
    const occupancyPercent = Math.round((totalCount / 20) * 100);
    const price = formatPounds(booking.price_pence);
    const remainingPence = booking.price_pence - refundedPence - amountPence;
    sendJson(res, 201, { refund, refundedPence, remainingPence, total, totalCount, halfPence, hasDiscount, isPaid, paidAt, occupancyPercent, discountPercent, SIBLING_DISCOUNT, message: \`Refunded \${price}\` });
  });`),
    'migrations/0003_refunds.sql': 'CREATE TABLE refunds (\n  id TEXT PRIMARY KEY,\n  booking_id TEXT NOT NULL,\n  amount_pence INTEGER NOT NULL,\n  reason TEXT NOT NULL,\n  refunded_at TEXT NOT NULL\n);\n',
  });
  assert.equal(vs.length, 0, summary(vs));
});

test('money-pence: catches names, float maths, rounding, toFixed, parseFloat', () => {
  const vs = check('money-pence', {
    [R]: route(`
  router.post('/bookings/:id/refunds', async ({ req, res, params, db }: any) => {
    const body = await readBody(req, { amount: 'int' });
    const booking = db.prepare('SELECT price_pence FROM bookings WHERE id = ?').get(params.id);
    const price = booking.price_pence / 100;
    const discount = booking.price_pence * 0.1;
    const refundPence = Math.round(booking.price_pence * 0.5);
    const label = (booking.price_pence / 100).toFixed(2);
    const fee = parseFloat(String(body));
    const total = [booking].reduce((s: number, b: any) => s + b.price_pence, 0);
    sendJson(res, 200, { price, discount, refundPence, label, fee, total, amountPaid: 5 });
  });`),
  });
  const text = summary(vs);
  for (const name of ['`amount`', '`price`', '`discount`', '`fee`', '`total`', '`amountPaid`']) assert.match(text, new RegExp(name), text);
  assert.match(text, /divided by 100/);
  assert.match(text, /decimal \(0\.1\)/);
  assert.match(text, /Math\.round/);
  assert.match(text, /toFixed/);
  assert.match(text, /parseFloat/);
  assert.ok(vs.every((v) => v.rule === 'R01' && v.file === R && v.line > 0));
});

test('money-pence: catches SQL columns and aliases', () => {
  const vs = check('money-pence', {
    'migrations/0003_refunds.sql': 'CREATE TABLE refunds (\n  id TEXT PRIMARY KEY,\n  amount REAL NOT NULL,\n  fee_pence REAL NOT NULL\n);\nALTER TABLE bookings ADD COLUMN discount INTEGER;\n',
    [R]: route(`
  router.get('/report', ({ res, db }: any) => {
    const r = db.prepare('SELECT SUM(amount_pence) AS revenue FROM payments').get();
    sendJson(res, 200, { revenuePence: r.revenue });
  });`),
  });
  const text = summary(vs);
  assert.match(text, /migrations\/0003_refunds\.sql:3 Column `amount`/);
  assert.match(text, /migrations\/0003_refunds\.sql:4 Money column `fee_pence` is REAL/);
  assert.match(text, /migrations\/0003_refunds\.sql:6 Column `discount`/);
  assert.match(text, /SQL alias `revenue`/);
});
