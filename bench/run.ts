// Benchmark runner: the same feature tasks, done by real coding agents,
// with and without the shared memory. Counts rule violations with checks/.
//
//   node --no-warnings bench/run.ts --agents claude,codex --conditions none,memory \
//        --tasks T1,T2 --concurrency 4 --rework 2 [--backend meko|local] [--conditions none,file,memory]
//
// Every number in the report comes from the result.json files this writes.

import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { seedMekoDatapack } from '../memory/meko-datapack.ts';
import { buildDatapack, toMarkdown } from '../memory/datapack.ts';
import { MekoClient } from '../memory/meko-client.ts';
import { DEFAULT_CLAUDE_MODEL, ROOT, checkApp, instructions, readJsonl, runAgent, sh, type Agent } from '../agents/lib.ts';

const APP = join(ROOT, 'app');
const STANDARDS = new Map(buildDatapack(join(ROOT, 'standards')).map((e) => [e.id, e]));

// none: no standards anywhere. memory: standards only in the shared memory.
// file: every standard pasted into CLAUDE.md / AGENTS.md (the static-file comparison).
// Drift experiment (a decision learned mid-stream, after the standards were written down):
// file-drift: CLAUDE.md has every standard (Claude's session learned ADR-007 and updated its own
//             file), AGENTS.md has every standard except ADR-007 (nobody updated Codex's file).
// memory-learned: the datapack has every standard except ADR-007; ADR-007 exists only as the memory
//             Claude Code saved in a real learn-once session (bench/fixtures/learned-adr-007.json).
type Condition = 'none' | 'memory' | 'file' | 'file-drift' | 'memory-learned';

interface Task { id: string; title: string; prompt: string; touches: string[] }
interface Violation { rule: string; check: string; file: string; line: number; message: string }
interface CheckResult { violations: Violation[]; counts: Record<string, number>; total: number; testsPassed: boolean | null }
interface Turn { kind: 'task' | 'rework'; prompt: string; seconds: number; exitCode: number; check: CheckResult; usage: Record<string, number>; costUsd: number | null }

const args = parseArgs(process.argv.slice(2));
const agents = (args.agents ?? 'claude,codex').split(',') as Agent[];
const conditions = (args.conditions ?? 'none,memory').split(',') as Condition[];
const concurrency = Number(args.concurrency ?? 4);
const maxRework = Number(args.rework ?? 2);
const backend = (args.backend ?? 'meko') as 'local' | 'meko';
const layout = (args.datapack ?? 'v1') as 'v1' | 'v2';
const claudeModel = args['claude-model'] ?? DEFAULT_CLAUDE_MODEL;
const codexModel = args['codex-model'] ?? '';
const timeoutMs = Number(args['timeout-min'] ?? 15) * 60_000;
const runId = args.run ?? new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = join(ROOT, 'bench', 'results', runId);
// Work dirs live outside the repo, under a fresh random /tmp folder. Agents also run in a
// bubblewrap sandbox (agents/lib.ts) that shows them only their own workspace.
const workRoot = mkdtempSync(join(args.work ?? '/tmp', 'rbw-'));
chmodSync(workRoot, 0o700);

const allTasks = loadTasks();
const taskIds = args.tasks ? args.tasks.split(',') : allTasks.map((t) => t.id);
const tasks = allTasks.filter((t) => taskIds.includes(t.id));

mkdirSync(outDir, { recursive: true });
mkdirSync(workRoot, { recursive: true });

// A pristine copy of the app is the baseline for every check.
const baselineDir = join(workRoot, '_baseline');
copyApp(baselineDir);

// The seeded memory every memory run starts from (one copy per run, so runs can't leak into each other).
const seedDb = join(workRoot, '_seed-memory.db');
if (conditions.includes('memory') && backend === 'local') {
  await sh('node', ['--no-warnings', join(ROOT, 'memory', 'datapack-cli.ts'), 'seed'], { RULEBOOK_MEMORY_DB: seedDb });
}

const meta = {
  runId, startedAt: new Date().toISOString(), agents, conditions, tasks: tasks.map((t) => t.id), maxRework, backend,
  datapackLayout: layout, claudeModel, codexModel: codexModel || 'codex default', concurrency, timeoutMin: timeoutMs / 60_000,
  versions: { claude: await version('claude'), codex: await version('codex'), node: process.version },
  gitCommit: (await sh('git', ['rev-parse', 'HEAD'], {}, ROOT)).stdout.trim() || null,
  // Uncommitted code changes only; results and demo output are written during runs.
  gitDirty: (await sh('git', ['status', '--porcelain', '--', '.', ':!bench/results', ':!demo/output'], {}, ROOT)).stdout.trim() !== '',
  codexDefaultModel: await codexDefaultModel(),
  meko: backend === 'meko' ? { url: new MekoClient().config.url, server: await new MekoClient().serverInfo() } : null,
};
writeFileSync(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));
console.log(`run ${runId}: ${tasks.length} tasks x ${agents.length} agents x ${conditions.length} conditions`);

const jobs: Array<() => Promise<void>> = [];
for (const task of tasks) for (const agent of agents) for (const condition of conditions) {
  jobs.push(() => runOne(task, agent, condition));
}
await pool(jobs, concurrency);
writeFileSync(join(outDir, 'meta.json'), JSON.stringify({ ...meta, finishedAt: new Date().toISOString() }, null, 2));
console.log(`done: ${outDir}`);

async function runOne(task: Task, agent: Agent, condition: Condition): Promise<void> {
  const name = `${task.id}-${agent}-${condition}`;
  const resultFile = join(outDir, `${name}.json`);
  if (existsSync(resultFile) && !args.force) { console.log(`skip ${name} (done)`); return; }
  const dir = join(workRoot, name);
  rmSync(dir, { recursive: true, force: true });
  copyApp(dir);
  const usesMemory = condition === 'memory' || condition === 'memory-learned';
  const mode = usesMemory ? backend : 'none';
  const all = buildDatapack(join(ROOT, 'standards'));
  const pasted = (entries: typeof all) => `\n${toMarkdown(entries, 'Project standards (follow all of these)')}`;
  const extraClaude = condition === 'file' || condition === 'file-drift' ? pasted(all) : '';
  const extraCodex = condition === 'file' ? pasted(all) : condition === 'file-drift' ? pasted(all.filter((e) => e.id !== 'ADR-007')) : '';
  writeFileSync(join(dir, 'AGENTS.md'), instructions(mode, 'codex', layout) + extraCodex);
  writeFileSync(join(dir, 'CLAUDE.md'), instructions(mode, 'claude', layout) + extraClaude);
  writeFileSync(join(dir, '.gitignore'), 'node_modules/\ndata/\n*.db\n');
  await sh('git', ['init', '-q'], {}, dir);
  await sh('git', ['add', '-A'], {}, dir);
  await sh('git', ['-c', 'user.email=bench@rulebook.local', '-c', 'user.name=bench', 'commit', '-qm', 'baseline'], {}, dir);

  const memDb = join(workRoot, `${name}.memory.db`);
  const memLog = join(outDir, `${name}.memory-log.jsonl`);
  if (condition === 'memory' && backend === 'local') cpSync(seedDb, memDb);
  // Meko: every memory run gets its own freshly seeded datapack, so runs can't learn from each other.
  const seeded = usesMemory && backend === 'meko'
    ? await seedMekoDatapack(`rulebook-bench-${runId}-${name}`, { layout, exclude: condition === 'memory-learned' ? ['ADR-007'] : [] })
    : null;
  if (seeded && condition === 'memory-learned') await addLearnedDecision(seeded.datapackId);
  const memory = usesMemory ? { backend, db: backend === 'local' ? memDb : undefined, datapackId: seeded?.datapackId, log: memLog } : null;

  const stateDir = join(workRoot, `${name}.state`);
  const turns: Turn[] = [];
  let sessionId: string | null = null;
  let prompt = `${task.prompt}\n\nWork in the current directory. When you're finished, \`npm test\` must pass.`;
  for (let i = 0; i <= maxRework; i++) {
    const kind = i === 0 ? 'task' : 'rework';
    const out = await runAgent({
      agent, dir, prompt, memory, sessionId, timeoutMs, logFile: join(outDir, `${name}.turn${i}.log`), sandbox: { stateDir },
      model: agent === 'claude' ? claudeModel : (codexModel || undefined),
    });
    sessionId = out.sessionId ?? sessionId;
    await sh('git', ['add', '-A'], {}, dir);
    writeFileSync(join(outDir, `${name}.turn${i}.patch`), (await sh('git', ['diff', '--cached', '--binary', 'HEAD'], {}, dir)).stdout);
    const check = await checkApp(dir, baselineDir) as CheckResult;
    turns.push({ kind, prompt, seconds: out.seconds, exitCode: out.code, check, usage: out.usage, costUsd: out.costUsd });
    console.log(`${name} turn ${i}: ${check.total} violations, tests ${check.testsPassed}`);
    if (check.total === 0 || i === maxRework || !sessionId) break;
    prompt = feedback(check);
  }

  const diff = await sh('git', ['diff', 'HEAD', '--stat'], {}, dir);
  await sh('git', ['add', '-A'], {}, dir);
  const patch = await sh('git', ['diff', '--cached', 'HEAD'], {}, dir);
  writeFileSync(join(outDir, `${name}.patch`), patch.stdout);
  const memoryCalls = readJsonl(memLog);
  const first = turns[0].check;
  const last = turns[turns.length - 1].check;
  const result = {
    task: task.id, title: task.title, agent, condition, backend: usesMemory ? backend : 'none', datapackId: seeded?.datapackId ?? null,
    model: agent === 'claude' ? claudeModel : (codexModel || meta.codexDefaultModel || 'codex default'),
    firstPass: { total: first.total, counts: first.counts, testsPassed: first.testsPassed },
    final: { total: last.total, counts: last.counts, testsPassed: last.testsPassed },
    reworkTurns: turns.length - 1,
    rulesRestated: turns.slice(1).reduce((n, t) => n + new Set(t.prompt.match(/\[(R\d\d|ADR-\d{3})\]/g) ?? []).size, 0),
    seconds: turns.reduce((n, t) => n + t.seconds, 0),
    memoryCalls,
    diffStat: diff.stdout.trim().split('\n').pop() ?? '',
    outsidePaths: outsidePaths(name, dir, turns.length),
    turns,
  };
  writeFileSync(resultFile, JSON.stringify(result, null, 2));
}

// Same feedback in every condition: the violations plus the full text of each broken rule,
// so no condition has to go looking for a standard it can't see.
function feedback(check: CheckResult): string {
  const lines = check.violations.map((v) => `- [${v.rule}] ${v.file}:${v.line} ${v.message}`);
  if (check.testsPassed === false && !check.violations.some((v) => v.check === 'tests')) lines.push('- [R06] `npm test` is failing.');
  const ids = [...new Set([...check.violations.map((v) => v.rule), ...(check.testsPassed === false ? ['R06'] : [])])];
  const rules = ids.map((id) => STANDARDS.get(id)).filter(Boolean).map((e) => `### ${e!.id} ${e!.title}\n${e!.body.replace(/^#\s.*\n+/, '').trim()}`);
  return `Our automated standards check found these problems in your change:\n${lines.join('\n')}\n\nThe rules involved:\n\n${rules.join('\n\n')}\n\nPlease fix them. \`npm test\` must still pass.`;
}

// Backstop for the sandbox: any /tmp or ~/cloud-work path in the agent's logs that isn't its own workspace.
function outsidePaths(name: string, dir: string, turns: number): string[] {
  const found = new Set<string>();
  for (let i = 0; i < turns; i++) {
    const f = join(outDir, `${name}.turn${i}.log`);
    if (!existsSync(f)) continue;
    for (const m of readFileSync(f, 'utf8').matchAll(/(\/tmp\/[A-Za-z0-9._\/-]+|\/home\/[A-Za-z0-9._-]+\/cloud-work[A-Za-z0-9._\/-]*|\/[A-Za-z0-9._\/-]+)/g)) {
      const p = m[1];
      if (!p.startsWith('/tmp/') && !p.includes('/cloud-work') && !p.startsWith(ROOT)) continue;
      if (p.startsWith(dir) || p.startsWith('/tmp/claude-') || /^\/tmp\/(tsx|node-compile-cache|v8-compile-cache)/.test(p)) continue;
      found.add(p);
    }
  }
  return [...found].slice(0, 50);
}

function copyApp(dest: string): void {
  rmSync(dest, { recursive: true, force: true });
  cpSync(APP, dest, { recursive: true, filter: (src) => !/[/\\](node_modules|data|\.git)([/\\]|$)/.test(src.slice(APP.length)) });
}

function loadTasks(): Task[] {
  const dir = join(ROOT, 'bench', 'tasks');
  return readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => {
    const text = readFileSync(join(dir, f), 'utf8');
    const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) throw new Error(`bad task file ${f}`);
    const fm = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
    return { id: fm.id, title: fm.title, touches: fm.touches.replace(/[[\]]/g, '').split(',').map((s: string) => s.trim()), prompt: m[2].trim() };
  });
}

async function version(cmd: string): Promise<string> {
  const r = await sh(cmd, ['--version'], {}, ROOT, 30_000);
  return r.stdout.trim();
}

// Saves the decision exactly as Claude Code saved it in the learn-once demo, under Claude's agent id.
async function addLearnedDecision(datapackId: string): Promise<void> {
  const fx = JSON.parse(readFileSync(join(ROOT, 'bench', 'fixtures', 'learned-adr-007.json'), 'utf8'));
  const m = new MekoClient();
  const conv = await m.call('conversation_create', { datapack_id: datapackId, agent_id: fx.agent_id, title: 'Cancel booking (decision from tech lead)' });
  await m.call('memory_add', { datapack_id: datapackId, conversation_id: conv.id, agent_id: fx.agent_id, text: fx.text });
}

// codex exec prints its model in the banner (not in --json output), so ask once.
async function codexDefaultModel(): Promise<string | null> {
  if (codexModel) return codexModel;
  const r = await sh('codex', ['exec', '--skip-git-repo-check', '--ignore-user-config', '--disable', 'apps', '--disable', 'plugins', '--ephemeral', '-s', 'read-only', 'Reply with the single word ok.'], {}, '/tmp', 120_000);
  return (r.stdout + r.stderr).match(/^model:\s*(\S+)/m)?.[1] ?? null;
}

async function pool(fns: Array<() => Promise<void>>, n: number): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < fns.length) {
      const fn = fns[next++];
      try { await fn(); } catch (err) { console.error('job failed:', err); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, fns.length) }, worker));
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = 'true';
    else { out[key] = next; i++; }
  }
  return out;
}

// Exit explicitly: keep-alive HTTP connections to Meko would otherwise hold the process open.
process.exit(0);
