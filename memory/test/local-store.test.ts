import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDatapack } from '../datapack.ts';
import { LocalStore, queryWords } from '../local-store.ts';
import { standardsDir } from '../paths.ts';

async function seeded(): Promise<{ store: LocalStore; done: () => void }> {
  const dir = mkdtempSync(join(tmpdir(), 'rulebook-store-'));
  const store = new LocalStore(join(dir, 'nested', 'memory.db'));
  for (const e of buildDatapack(standardsDir)) await store.write(e);
  return { store, done: () => { store.close(); rmSync(dir, { recursive: true, force: true }); } };
}

test('queryWords strips FTS syntax and stopwords', () => {
  assert.deepEqual(queryWords('our rule about "money" (refunds*) OR NEAR:x'), ['rule', 'money', 'refunds', 'near', 'x']);
  assert.deepEqual(queryWords('the'), ['the']);
  assert.deepEqual(queryWords('  ""()*  '), []);
});

test('search ranks R01 first for money', async () => {
  const { store, done } = await seeded();
  try {
    assert.equal((await store.search('money'))[0].id, 'R01');
    assert.equal((await store.search('our rule about money'))[0].id, 'R01');
    assert.equal((await store.search('refund pence rounding'))[0].id, 'R01');
  } finally {
    done();
  }
});

test('search finds ADR-007 first for errors', async () => {
  const { store, done } = await seeded();
  try {
    assert.equal((await store.search('errors'))[0].id, 'ADR-007');
    assert.equal((await store.search('error responses'))[0].id, 'ADR-007');
  } finally {
    done();
  }
});

test('search tolerates FTS syntax, ids, partial words and empty queries', async () => {
  const { store, done } = await seeded();
  try {
    assert.ok((await store.search('"logging" AND (pii* OR')).some((e) => e.id === 'R03'));
    assert.equal((await store.search('adr-007'))[0].id, 'ADR-007');
    assert.equal((await store.search('migrat'))[0].id, 'R05'); // LIKE fallback
    assert.deepEqual(await store.search('***'), []);
    assert.equal((await store.search('database', 2)).length, 2);
  } finally {
    done();
  }
});

test('remember-style writes get DEC-001, DEC-002, NOTE-001 and are searchable', async () => {
  const { store, done } = await seeded();
  try {
    const a = await store.write({ kind: 'decision', title: 'Cancellations refund in full up to 48 hours before', body: 'Use applyPercent.', tags: ['bookings', 'Refunds'] });
    assert.equal(a.id, 'DEC-001');
    assert.deepEqual(a.tags, ['bookings', 'refunds']);
    assert.equal((await store.write({ kind: 'decision', title: 'Second', body: 'x' })).id, 'DEC-002');
    assert.equal((await store.write({ kind: 'note', title: 'A note', body: 'y' })).id, 'NOTE-001');
    assert.equal((await store.search('cancellations'))[0].id, 'DEC-001');
    assert.equal((await store.get('dec-001'))?.title, a.title);
    assert.equal((await store.list()).length, 17);
    assert.equal(await store.remove('DEC-002'), true);
    assert.equal(await store.remove('DEC-002'), false);
    assert.equal(await store.get('DEC-002'), null);
    assert.equal((await store.write({ kind: 'decision', title: 'Third', body: 'z' })).id, 'DEC-002');
    store.clear();
    assert.deepEqual(await store.list(), []);
  } finally {
    done();
  }
});
