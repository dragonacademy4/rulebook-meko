import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDatapack, parseFrontmatter, readDatapack, toMarkdown, writeDatapack } from '../datapack.ts';
import { standardsDir } from '../paths.ts';

test('parseFrontmatter reads scalars, lists and booleans', () => {
  const { data, body } = parseFrontmatter('---\nid: X1\ntitle: "Hello"\ntags: [a, b ,c]\nlearned: true\n---\n# Body\n\ntext\n');
  assert.deepEqual(data, { id: 'X1', title: 'Hello', tags: ['a', 'b', 'c'], learned: true });
  assert.equal(body, '# Body\n\ntext');
});

test('buildDatapack parses the real standards into 14 entries', () => {
  const entries = buildDatapack(standardsDir);
  const ids = entries.map((e) => e.id);
  assert.deepEqual(ids, ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10', 'ADR-001', 'ADR-002', 'ADR-003', 'ADR-007']);
  for (const e of entries) {
    assert.equal(e.kind, e.id.startsWith('R') ? 'rule' : 'decision', e.id);
    assert.equal(e.author, 'standards');
    assert.match(e.source, /^standards\/(rules|adr)\/.+\.md$/);
    assert.ok(e.title.length > 0 && e.body.length > 0 && e.tags.length > 0, e.id);
    assert.ok(!Number.isNaN(Date.parse(e.createdAt)));
  }
  const r01 = entries[0];
  assert.equal(r01.title, 'Money is integer pence');
  assert.deepEqual(r01.tags, ['money', 'pricing', 'refunds', 'discounts', 'database']);
  assert.equal(r01.source, 'standards/rules/R01-money-in-pence.md');
  assert.ok(!r01.body.startsWith('---'));
  assert.match(entries.find((e) => e.id === 'ADR-007')!.body, /sendProblem/);
});

test('writeDatapack writes a portable datapack.json with a manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rulebook-pack-'));
  try {
    const file = join(dir, 'out', 'datapack.json');
    writeDatapack(buildDatapack(standardsDir), file);
    const pack = readDatapack(file);
    assert.equal(pack.manifest.name, 'rulebook-standards');
    assert.equal(pack.manifest.count, 14);
    assert.equal(pack.entries.length, 14);
    assert.ok(pack.manifest.version && pack.manifest.builtAt);
    assert.ok(readFileSync(file, 'utf8').endsWith('\n'));
    assert.match(toMarkdown(pack.entries), /## R01: Money is integer pence/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
