import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { formatUkDate, formatUkTime } from '../src/lib/dates.ts';
import { newId } from '../src/lib/ids.ts';
import { applyPercent, formatPounds } from '../src/lib/money.ts';
import { validate } from '../src/lib/validate.ts';

describe('money', () => {
  test('applyPercent rounds half up to whole pence', () => {
    assert.equal(applyPercent(1250, 10), 125);
    assert.equal(applyPercent(1050, 15), 158); // 157.5
    assert.equal(applyPercent(999, 10), 100); // 99.9
    assert.equal(applyPercent(1001, 10), 100); // 100.1
    assert.equal(applyPercent(650, 0), 0);
    assert.equal(applyPercent(650, 100), 650);
  });

  test('formatPounds formats pence as pounds', () => {
    assert.equal(formatPounds(1250), '£12.50');
    assert.equal(formatPounds(5), '£0.05');
    assert.equal(formatPounds(0), '£0.00');
    assert.equal(formatPounds(123456), '£1234.56');
    assert.equal(formatPounds(-650), '-£6.50');
  });
});

describe('dates', () => {
  test('formatUkDate gives dd/mm/yyyy', () => {
    assert.equal(formatUkDate('2026-12-04T16:30:00Z'), '04/12/2026');
    assert.equal(formatUkDate('2026-12-04'), '04/12/2026');
  });

  test('formatUkDate uses London time near midnight in summer', () => {
    assert.equal(formatUkDate('2026-07-03T23:30:00Z'), '04/07/2026');
  });

  test('formatUkTime gives 24-hour Europe/London time, including BST', () => {
    assert.equal(formatUkTime('2026-12-04T16:30:00Z'), '16:30');
    assert.equal(formatUkTime('2026-07-04T08:00:00Z'), '09:00');
    assert.equal(formatUkTime('2026-12-04T00:05:00Z'), '00:05');
  });
});

describe('validate', () => {
  const schema = { name: 'string', ageBand: 'string', quantity: 'int?', active: 'bool?' } as const;

  test('accepts a valid body and drops unknown fields', () => {
    const result = validate({ name: 'Arlo', ageBand: '2-4', quantity: 2, extra: 'x' }, schema);
    assert.deepEqual(result, { ok: true, value: { name: 'Arlo', ageBand: '2-4', quantity: 2 } });
  });

  test('reports missing and wrongly typed fields', () => {
    const result = validate({ name: '', quantity: 1.5, active: 'yes' }, schema);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.deepEqual(result.errors, [
        'name must be a non-empty string',
        'ageBand is required',
        'quantity must be an integer',
        'active must be true or false',
      ]);
    }
  });

  test('rejects bodies that are not objects', () => {
    assert.equal(validate([1, 2], schema).ok, false);
    assert.equal(validate('text', schema).ok, false);
    assert.equal(validate(null, schema).ok, false);
  });
});

describe('ids', () => {
  test('newId gives prefix + 12 base36 chars', () => {
    assert.match(newId('bkg'), /^bkg_[0-9a-z]{12}$/);
  });

  test('newId values are unique', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId('ses')));
    assert.equal(ids.size, 1000);
  });
});
