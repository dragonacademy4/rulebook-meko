// Re-scores a finished benchmark run with the current checks/, from the patch saved after
// every turn. Use it when a check is fixed, so old runs are judged by the same instrument.
//
//   node --no-warnings bench/rescore.ts <run-id>

import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runChecks } from '../checks/index.ts';
import { ROOT, sh } from '../agents/lib.ts';

const runId = process.argv[2];
if (!runId) throw new Error('usage: bench/rescore.ts <run-id>');
const dir = join(ROOT, 'bench', 'results', runId);
const APP = join(ROOT, 'app');
const work = mkdtempSync(join(tmpdir(), 'rulebook-rescore-'));
const baseline = join(work, '_baseline');
cpSync(APP, baseline, { recursive: true, filter: (s) => !/[/\\](node_modules|data)([/\\]|$)/.test(s.slice(APP.length)) });

let changed = 0;
for (const f of readdirSync(dir).filter((x) => /^T\d+-.+\.json$/.test(x))) {
  const result = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const name = f.replace(/\.json$/, '');
  for (let i = 0; i < result.turns.length; i++) {
    const patch = join(dir, `${name}.turn${i}.patch`);
    if (!existsSync(patch)) continue;
    const ws = join(work, `${name}-${i}`);
    cpSync(baseline, ws, { recursive: true });
    await sh('git', ['init', '-q'], {}, ws);
    if (readFileSync(patch, 'utf8').trim()) {
      const r = await sh('git', ['apply', '--whitespace=nowarn', patch], {}, ws);
      if (r.code !== 0) { console.error(`${name} turn ${i}: patch did not apply: ${r.stderr}`); continue; }
    }
    rmSync(join(ws, '.git'), { recursive: true, force: true });
    const check = await runChecks({ appDir: ws, baselineDir: baseline, runTests: true });
    if (check.total !== result.turns[i].check.total) changed++;
    result.turns[i].check = check;
    rmSync(ws, { recursive: true, force: true });
  }
  const first = result.turns[0].check;
  const last = result.turns[result.turns.length - 1].check;
  result.firstPass = { total: first.total, counts: first.counts, testsPassed: first.testsPassed };
  result.final = { total: last.total, counts: last.counts, testsPassed: last.testsPassed };
  result.rescoredAt = new Date().toISOString();
  writeFileSync(join(dir, f), JSON.stringify(result, null, 2));
}
rmSync(work, { recursive: true, force: true });
console.log(`rescored ${runId}: ${changed} turn scores changed`);
