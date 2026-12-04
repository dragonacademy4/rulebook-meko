// Turns benchmark runs (bench/results/<run>/*.json) into REPORT.md and chart.svg.
// Only reads what bench/run.ts measured. Nothing here is typed in by hand.
//
//   node --no-warnings bench/report.ts <run-id> [<more run ids>...] [--out <dir>]
//
// With several runs, results are pooled; memory runs that used datapack layout v2 are kept
// as their own condition ("memory-v2"), so v1 and v2 are never mixed.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const outIdx = argv.indexOf('--out');
const outArg = outIdx >= 0 ? argv.splice(outIdx, 2)[1] : null;
const titleIdx = argv.indexOf('--title');
const chartTitle = titleIdx >= 0 ? argv.splice(titleIdx, 2)[1] : 'Rule violations per task, first attempt';
const runIds = argv.length ? argv : [latestRun()];
const runId = runIds.join(' + ');
const metas = runIds.map((id) => JSON.parse(readFileSync(join(ROOT, 'bench', 'results', id, 'meta.json'), 'utf8')));
const meta = metas[0];
const dir = outArg ? resolve(outArg) : join(ROOT, 'bench', 'results', runIds[0]);
mkdirSync(dir, { recursive: true });

interface Result {
  task: string; title: string; agent: string; condition: string; model: string; backend: string;
  firstPass: { total: number; counts: Record<string, number>; testsPassed: boolean | null };
  final: { total: number; counts: Record<string, number>; testsPassed: boolean | null };
  reworkTurns: number; rulesRestated: number; seconds: number; outsidePaths?: string[]; memoryCalls: Array<{ tool: string; tokenSavings?: { tokens_saved?: number } }>;
  turns: Array<{ usage: Record<string, number>; costUsd: number | null }>;
}

const results: Result[] = runIds.flatMap((id, i) => {
  const d = join(ROOT, 'bench', 'results', id);
  return readdirSync(d).filter((f) => /^T\d+-.+\.json$/.test(f)).map((f) => {
    const r = JSON.parse(readFileSync(join(d, f), 'utf8'));
    if (r.condition === 'memory' && metas[i].datapackLayout === 'v2') r.condition = 'memory-v2';
    r.runId = id;
    return r;
  });
});

const agents = [...new Set(results.map((r) => r.agent))].sort();
const conditions = ['none', 'file', 'memory', 'memory-v2', 'file-drift', 'memory-learned'].filter((c) => results.some((r) => r.condition === c));
const label: Record<string, string> = { none: 'No standards', file: 'Standards file in repo', memory: results.some((r) => r.condition === 'memory-v2') ? 'Shared Meko memory (v1)' : 'Shared Meko memory', 'memory-v2': 'Shared Meko memory (v2)', 'file-drift': 'Two files, drifted', 'memory-learned': 'Meko, decision learned by Claude' };
const agentLabel: Record<string, string> = { claude: 'Claude Code', codex: 'Codex CLI' };

interface Summary { distinctRules: number; firstPassNo007: number; leaks: number; runs: number; firstPass: number; final: number; cleanFirst: number; rework: number; restated: number; testsFirst: number; testsFinal: number; seconds: number; memoryCalls: number; inputTokens: number; outputTokens: number; costUsd: number; mekoSaved: number }
function summarise(rs: Result[]): Summary {
  return {
    distinctRules: sum(rs.map((r) => Object.values(r.firstPass.counts).filter((n) => n > 0).length)),
    firstPassNo007: sum(rs.map((r) => r.firstPass.total - (r.firstPass.counts['ADR-007'] ?? 0))),
    leaks: rs.filter((r) => (r.outsidePaths ?? []).length > 0).length,
    runs: rs.length,
    firstPass: sum(rs.map((r) => r.firstPass.total)),
    final: sum(rs.map((r) => r.final.total)),
    cleanFirst: rs.filter((r) => r.firstPass.total === 0).length,
    rework: sum(rs.map((r) => r.reworkTurns)),
    restated: sum(rs.map((r) => r.rulesRestated)),
    testsFirst: rs.filter((r) => r.firstPass.testsPassed).length,
    testsFinal: rs.filter((r) => r.final.testsPassed).length,
    seconds: sum(rs.map((r) => r.seconds)),
    memoryCalls: sum(rs.map((r) => r.memoryCalls.length)),
    // Input counts every token the model read, cached or not (Claude reports cache reads separately; Codex includes them).
    inputTokens: sum(rs.flatMap((r) => r.turns.map((t) => (t.usage.inputTokens ?? 0) + (t.usage.cacheReadTokens ?? 0) + (t.usage.cacheWriteTokens ?? 0)))),
    outputTokens: sum(rs.flatMap((r) => r.turns.map((t) => (t.usage.outputTokens ?? 0)))),
    costUsd: sum(rs.flatMap((r) => r.turns.map((t) => t.costUsd ?? 0))),
    mekoSaved: sum(rs.flatMap((r) => r.memoryCalls.map((c) => c.tokenSavings?.tokens_saved ?? 0))),
  };
}

const groups: Array<{ agent: string; condition: string; s: Summary }> = [];
for (const agent of [...agents, 'all']) for (const condition of conditions) {
  const rs = results.filter((r) => r.condition === condition && (agent === 'all' || r.agent === agent));
  if (rs.length) groups.push({ agent, condition, s: summarise(rs) });
}

const ruleIds = [...new Set(results.flatMap((r) => Object.keys(r.firstPass.counts)))].sort(ruleOrder);
const md: string[] = [];
md.push(`# Benchmark run ${runId}`, '');
md.push(`Backend for shared memory: **${meta.backend}**${meta.backend === 'local' ? ' (local SQLite MCP server, not Meko)' : ''}. ` +
  `Agents: Claude Code ${meta.versions.claude.replace(' (Claude Code)', '')} with ${meta.claudeModel}; ${meta.versions.codex} with ${meta.codexDefaultModel ?? meta.codexModel}. ` +
  `Up to ${meta.maxRework} rework turns per run. Runs started between ${metas.map((m) => m.startedAt).sort()[0]} and ${metas.map((m) => m.finishedAt ?? m.startedAt).sort().at(-1)} (UTC, which is UK time in December).`, '');
md.push(`${results.length} runs found (expected ${metas.reduce((n, m) => n + m.tasks.length * m.agents.length * m.conditions.length, 0)}). Git commit${metas.length > 1 ? 's' : ''}: ${metas.map((m) => `${(m.gitCommit ?? 'unknown').slice(0, 7)}${m.gitDirty ? ' (uncommitted files present at start; see bench/README.md)' : ''}`).join(', ')}. Codex default model: ${meta.codexDefaultModel ?? 'unknown'}. Datapack layout per run: ${metas.map((m, i) => `${runIds[i]}=${m.datapackLayout ?? 'v1'}`).join(', ')}.`, '');
if (results.some((r) => r.condition === 'memory-v2')) md.push('**Memory v1 vs v2.** v1 loads the standards into the datapack\'s knowledge base only. v2, made after v1\'s results showed broad queries missing ADR-007, adds one short Meko memory per standard and one line in the project file asking agents to search once per topic. Both are reported, and v2 was run separately.', '');
md.push('## Headline', '');
md.push('Averages are per run (one run = one agent doing one feature task). Lower is better for violations.', '');
md.push('| Agent | Condition | Runs | Violations per run, first attempt | ...excluding ADR-007 | Distinct rules broken per run | Clean first time | Rework turns | Rules restated | Violations left at end | Tests pass (final) | Memory tool calls | Agent time (min) |');
md.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|');
for (const g of groups) {
  const s = g.s;
  const avg = (n: number) => (n / s.runs).toFixed(2);
  md.push(`| ${g.agent === 'all' ? '**All**' : agentLabel[g.agent] ?? g.agent} | ${label[g.condition]} | ${s.runs} | ${avg(s.firstPass)} | ${avg(s.firstPassNo007)} | ${avg(s.distinctRules)} | ${s.cleanFirst}/${s.runs} | ${s.rework} | ${s.restated} | ${s.final} | ${s.testsFinal}/${s.runs} | ${s.memoryCalls} | ${(s.seconds / 60).toFixed(1)} |`);
}
const leaky = results.filter((r) => (r.outsidePaths ?? []).length);
md.push('', `Sandbox check: ${leaky.length === 0 ? 'no run\'s agent logs mention a path outside its own workspace.' : `${leaky.length} run(s) mention a /tmp or ~/cloud-work path outside their workspace: ${leaky.map((r) => `${(r as any).runId}/${r.task}-${r.agent}-${r.condition}: ${(r.outsidePaths ?? []).map((p) => '`' + p + '`').join(', ')}`).join('; ')}. Inside the sandbox /tmp is a private, empty tmpfs, so a path there that isn't another run's workspace is a file the agent created itself. Check the list above.`}`);
md.push('', '## Tokens', '');
md.push('| Agent | Condition | Input tokens (incl. cached) | Output tokens | Claude cost (USD, as reported) | Meko-reported tokens saved by context_search |');
md.push('|---|---|---:|---:|---:|---:|');
for (const g of groups.filter((x) => x.agent !== 'all')) {
  const s = g.s;
  md.push(`| ${agentLabel[g.agent] ?? g.agent} | ${label[g.condition]} | ${s.inputTokens.toLocaleString('en-GB')} | ${s.outputTokens.toLocaleString('en-GB')} | ${g.agent === 'claude' ? s.costUsd.toFixed(2) : 'n/a'} | ${g.condition.startsWith('memory') ? s.mekoSaved.toLocaleString('en-GB') : '-'} |`);
}
md.push('', 'Token counts come from each CLI\'s own usage report (Claude Code `--output-format json`, Codex `--json` turn.completed events), summed over the task turn and any rework turns. "Tokens saved" is Meko\'s own `token_savings` estimate returned by `context_search` (what it did not have to send compared with the whole matching context), not our measurement.');
md.push('', '## First-pass violations by rule (all agents)', '');
md.push(`| Rule | ${conditions.map((c) => label[c]).join(' | ')} |`, `|---|${conditions.map(() => '---:').join('|')}|`);
for (const id of ruleIds) {
  md.push(`| ${id} | ${conditions.map((c) => sum(results.filter((r) => r.condition === c).map((r) => r.firstPass.counts[id] ?? 0))).join(' | ')} |`);
}
md.push('', '## Every run', '');
md.push('| Task | Agent | Condition | First pass | Rework turns | Final | Tests (final) | Memory calls | Seconds |', '|---|---|---|---:|---:|---:|---|---:|---:|');
for (const r of [...results].sort((a, b) => a.task.localeCompare(b.task) || a.agent.localeCompare(b.agent) || a.condition.localeCompare(b.condition))) {
  const rules = Object.entries(r.firstPass.counts).filter(([, n]) => n > 0).map(([k, n]) => `${k}×${n}`).join(' ');
  md.push(`| ${r.task} ${r.title} | ${r.agent} | ${r.condition} | ${r.firstPass.total}${rules ? ` (${rules})` : ''} | ${r.reworkTurns} | ${r.final.total} | ${r.final.testsPassed ? 'pass' : 'FAIL'} | ${r.memoryCalls.length} | ${r.seconds} |`);
}
md.push('', `Raw data: ${runIds.map((id) => `bench/results/${id}/`).join(', ')} (per-run JSON, a patch after every turn, agent logs, Meko call logs). ` +
  'Definitions: *violations* are counted by `checks/` against the untouched app as baseline (failing tests count as one R06 violation). ' +
  '*Rework turns* are follow-up prompts that fed the check output back to the same agent session. *Rules restated* counts the distinct rules named in those prompts, i.e. how often a person would have had to repeat a standard.');
writeFileSync(join(dir, 'REPORT.md'), md.join('\n') + '\n');
writeFileSync(join(dir, 'chart.svg'), chart());
console.log(md.join('\n'));

// Grouped bars: first-pass violations per agent, one bar per condition, direct labels.
function chart(): string {
  const per = groups.filter((g) => g.agent !== 'all');
  const cats = per.map((g) => g.agent).filter((a, i, xs) => xs.indexOf(a) === i);
  const conds = conditions.filter((c) => per.some((g) => g.condition === c));
  const W = 760, left = 56, right = 24, top = 112, bottom = 56;
  const H = 440;
  const max = Math.max(0.5, ...per.map((g) => g.s.firstPass / g.s.runs));
  const step = max > 4 ? 2 : max > 2 ? 1 : 0.5;
  const niceMax = Math.ceil(max / step) * step;
  const plotW = W - left - right, plotH = H - top - bottom;
  const band = plotW / Math.max(1, cats.length);
  const barW = Math.min(64, (band - 40) / conds.length - 2);
  const color: Record<string, string> = { none: 'var(--series-2)', file: 'var(--series-3)', memory: 'var(--series-1)', 'memory-v2': 'var(--series-4)', 'file-drift': 'var(--series-2)', 'memory-learned': 'var(--series-1)' };
  const y = (v: number) => top + plotH - (v / niceMax) * plotH;
  const runsPerBar = [...new Set(per.map((g) => g.s.runs))];
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d" font-family="system-ui, -apple-system, Segoe UI, sans-serif">`);
  out.push(`<title id="t">Rule violations per task on the first attempt, by agent and condition</title>`);
  out.push(`<desc id="d">${per.map((g) => `${agentLabel[g.agent] ?? g.agent}, ${label[g.condition]}: ${(g.s.firstPass / g.s.runs).toFixed(2)} violations per task over ${g.s.runs} runs`).join('. ')}.</desc>`);
  out.push(`<style>svg{--surface-1:#fcfcfb;--text-primary:#0b0b0b;--text-secondary:#52514e;--grid:#e4e3df;--series-1:#2a78d6;--series-2:#eb6834;--series-3:#1baf7a;--series-4:#eda100}@media (prefers-color-scheme:dark){svg{--surface-1:#1a1a19;--text-primary:#ffffff;--text-secondary:#c3c2b7;--grid:#3a3936;--series-1:#3987e5;--series-2:#d95926;--series-3:#199e70;--series-4:#c98500}}</style>`);
  out.push(`<rect width="${W}" height="${H}" fill="var(--surface-1)"/>`);
  out.push(`<text x="${left}" y="30" font-size="18" font-weight="600" fill="var(--text-primary)">${chartTitle}</text>`);
  out.push(`<text x="${left}" y="52" font-size="13" fill="var(--text-secondary)">Average of ${runsPerBar.join('–')} runs per bar · counted by checks/ · lower is better</text>`);
  // legend: left-aligned row under the subtitle
  let lx = left;
  for (const c of conds) {
    out.push(`<rect x="${lx}" y="70" width="12" height="12" rx="3" fill="${color[c]}"/><text x="${lx + 18}" y="80" font-size="12.5" fill="var(--text-secondary)">${label[c]}</text>`);
    lx += 18 + label[c].length * 6.6 + 18;
  }
  for (let v = 0; v <= niceMax + 1e-9; v += step) {
    out.push(`<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/>`);
    out.push(`<text x="${left - 8}" y="${y(v) + 4}" font-size="12" text-anchor="end" fill="var(--text-secondary)">${v}</text>`);
  }
  cats.forEach((a, i) => {
    const cx = left + band * i + band / 2;
    const totalW = conds.length * barW + (conds.length - 1) * 2;
    conds.forEach((c, j) => {
      const g = per.find((x) => x.agent === a && x.condition === c);
      if (!g) return;
      const v = g.s.firstPass / g.s.runs;
      const x = cx - totalW / 2 + j * (barW + 2);
      const h = Math.max(0, top + plotH - y(v));
      const r = Math.min(4, h / 2);
      const path = h > 0.5
        ? `M${x},${top + plotH} V${y(v) + r} Q${x},${y(v)} ${x + r},${y(v)} H${x + barW - r} Q${x + barW},${y(v)} ${x + barW},${y(v) + r} V${top + plotH} Z`
        : '';
      out.push(`<g><title>${agentLabel[a] ?? a}, ${label[c]}: ${v.toFixed(2)} violations per task over ${g.s.runs} runs (clean first time ${g.s.cleanFirst}/${g.s.runs})</title>${path ? `<path d="${path}" fill="${color[c]}"/>` : ''}<rect x="${x - 1}" y="${top}" width="${barW + 2}" height="${plotH}" fill="transparent"/>` +
        `<text x="${x + barW / 2}" y="${y(v) - 7}" font-size="13" font-weight="600" text-anchor="middle" fill="var(--text-primary)" style="font-variant-numeric:tabular-nums">${v.toFixed(2)}</text></g>`);
    });
    out.push(`<text x="${cx}" y="${top + plotH + 24}" font-size="14" text-anchor="middle" fill="var(--text-primary)">${agentLabel[a] ?? a}</text>`);
  });
  out.push(`<line x1="${left}" x2="${W - right}" y1="${top + plotH}" y2="${top + plotH}" stroke="var(--text-secondary)" stroke-width="1"/>`);
  out.push(`<text x="${left}" y="${H - 12}" font-size="11.5" fill="var(--text-secondary)">Source: ${outArg ? 'bench/results/' + dir.split('/').pop() : 'bench/results/' + runIds[0]}/REPORT.md, built from the raw JSON of every run.</text>`);
  out.push('</svg>');
  return out.join('\n');
}

function sum(xs: number[]): number { return xs.reduce((a, b) => a + b, 0); }
function ruleOrder(a: string, b: string): number { return (a.startsWith('ADR') ? 1 : 0) - (b.startsWith('ADR') ? 1 : 0) || a.localeCompare(b); }
function latestRun(): string {
  const runs = readdirSync(join(ROOT, 'bench', 'results')).sort();
  if (!runs.length) throw new Error('no runs in bench/results');
  return runs[runs.length - 1];
}
