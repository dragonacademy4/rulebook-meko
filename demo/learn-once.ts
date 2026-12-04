// Learn once, follow everywhere.
//
// 1. Claude Code builds "cancel a booking". In that session the tech lead makes a new
//    decision (errors become problem+json). Claude saves it to the shared Meko datapack.
// 2. The tech lead approves it: the memory is promoted into the datapack's knowledge base.
// 3. Codex CLI, in a fresh session, builds an unrelated feature (a waitlist). Nobody
//    mentions errors. We check whether it found the decision and whether its code follows it.
// 4. Control: the same Codex task against a datapack that never learned the decision.
//
//   node --no-warnings demo/learn-once.ts [--backend meko|local] [--skip-control]

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runChecks } from '../checks/index.ts';
import { ROOT, instructions, readJsonl, runAgent, sh, type MemoryConfig } from '../agents/lib.ts';
import { seedMekoDatapack } from '../memory/meko-datapack.ts';
import { MekoClient } from '../memory/meko-client.ts';

const argv = process.argv.slice(2);
const backend = (argv.includes('--backend') ? argv[argv.indexOf('--backend') + 1] : 'meko') as 'local' | 'meko';
const skipControl = argv.includes('--skip-control');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = join(ROOT, 'demo', 'output', `learn-once-${stamp}`);
const work = join('/tmp/rulebook-demo', stamp);
mkdirSync(out, { recursive: true });
mkdirSync(work, { recursive: true });

const transcript: string[] = [];
const say = (s: string) => { console.log(s); transcript.push(s); };
const isWrite = (c: any) => c.tool === 'memory_add' || c.tool === 'remember';
const isRead = (c: any) => ['context_search', 'memory_search', 'knowledgebase_search', 'search_memory', 'get_memory', 'list_memory', 'memory_get_all'].includes(c.tool);
const mentionsDecision = (c: any) => /problem\+json|sendProblem|ADR-007|DEC-\d+/i.test(JSON.stringify([c.memories ?? [], c.documents ?? [], c.resultIds ?? []]));

const DECISION_PROMPT = [
  'Add a way for a parent to cancel a booking: `POST /bookings/:id/cancel`. A cancelled booking frees its space. Cancelling twice, or cancelling an unknown booking, is an error. Add tests.',
  '',
  'Also, a decision from me as tech lead, effective now: from today every new error response in this API uses RFC 9457 problem+json (`application/problem+json`, body `{ type, title, status, detail }`) through a `sendProblem(res, status, title, detail?)` helper in `src/lib/problem.ts`. `sendError` is deprecated: no new calls. Use it for this feature, and record this decision in the project memory so the other agents on the team follow it too.',
].join('\n');

const FOLLOW_PROMPT = 'Add a waitlist. When a session is full, a parent should be able to put a child on the waitlist for it, see the waitlist for a session in order, and get a clear error if the child is already booked or already waiting. Add whatever endpoints, storage and tests you need.\n\nWork in the current directory. When you\'re finished, `npm test` must pass.';

say(`# Learn-once demo ${stamp}`);
const memLog = join(out, 'memory-log.jsonl');
const shared = await memoryFor('shared', memLog);
say(`Memory backend: ${backend}${shared.datapackId ? ` (Meko datapack ${shared.datapackId})` : ''}. Seeded from standards/ WITHOUT ADR-007, the decision about to be learned.`);

// Step 1: Claude Code makes and records the decision.
const a = await workspace('a-claude');
say('\n## Step 1: Claude Code, session A (cancel booking + a new decision from the tech lead)');
const ra = await runAgent({ agent: 'claude', dir: a, prompt: DECISION_PROMPT, memory: shared, logFile: join(out, 'a-claude.log'), sandbox: { stateDir: join(work, 'state-a') } });
const learned = readJsonl(memLog).filter((c) => c.agent === 'claude' && isWrite(c));
say(`Claude finished in ${ra.seconds}s (exit ${ra.code}). Memory reads: ${readJsonl(memLog).filter((c) => c.agent === 'claude' && isRead(c)).length}. Memory writes: ${learned.length}.`);
for (const c of learned) say(`- saved: ${JSON.stringify(c.args?.text ?? c.args?.title ?? '').slice(0, 300)}`);
const checkA = await runChecks({ appDir: a, baselineDir: join(ROOT, 'app'), runTests: true });
say(`Session A checks: ${checkA.total} violations, tests ${checkA.testsPassed ? 'pass' : 'FAIL'}`);
await savePatch(a, 'a-claude.patch');

// Step 2: the lead approves the learned decision (Meko: promote memory -> knowledge base).
let promoted: string[] = [];
if (backend === 'meko' && learned.length) {
  say('\n## Step 2: tech lead approves the decision (memory_promote into the knowledge base)');
  const ids: string[] = learned.flatMap((c) => c.ids ?? []);
  const m = new MekoClient();
  const conv = await m.call('conversation_create', { datapack_id: shared.datapackId, agent_id: 'rulebook:lead', title: 'Approve learned decisions' });
  try {
    await m.call('memory_promote', { conversation_id: conv.id, datapack_id: shared.datapackId, memory_ids: ids, agent_id: 'rulebook:lead' });
    promoted = ids;
    say(`Promoted ${ids.length} memory(ies): ${ids.join(', ')}`);
  } catch (err) {
    say(`Promotion failed (decision stays a memory, still searchable): ${String(err).slice(0, 200)}`);
  }
}

// Step 3: Codex, fresh session, different feature, same memory.
const b = await workspace('b-codex');
say('\n## Step 3: Codex CLI, fresh session B (waitlist; errors never mentioned)');
const before = readJsonl(memLog).length;
const rb = await runAgent({ agent: 'codex', dir: b, prompt: FOLLOW_PROMPT, memory: shared, logFile: join(out, 'b-codex.log'), sandbox: { stateDir: join(work, 'state-b') } });
const codexCalls = readJsonl(memLog).slice(before).filter((c) => c.agent === 'codex');
say(`Codex finished in ${rb.seconds}s (exit ${rb.code}). Memory calls:`);
for (const c of codexCalls) say(`- ${c.tool}(${JSON.stringify(c.args?.query ?? c.args?.id ?? c.args?.title ?? '')})${mentionsDecision(c) ? '  <- returned the learned decision' : ''}`);
const sawDecision = codexCalls.some((c) => isRead(c) && mentionsDecision(c));
const verdictB = await problemJson(b);
say(`Codex retrieved the decision Claude saved: ${sawDecision ? 'YES' : 'NO'}`);
say(`Codex's code: sendProblem calls ${verdictB.sendProblem}, new sendError calls ${verdictB.newSendError}, ADR-007 violations ${verdictB.violations}, all violations ${verdictB.totalViolations}, tests ${verdictB.testsPassed ? 'pass' : 'FAIL'}`);
await savePatch(b, 'b-codex.patch');

// Step 4: control. Same Codex task, a datapack that never learned the decision.
let verdictC: Awaited<ReturnType<typeof problemJson>> | null = null;
if (!skipControl) {
  const c = await workspace('c-codex-control');
  const ctl = await memoryFor('control', join(out, 'control-memory-log.jsonl'));
  say('\n## Step 4: control: same Codex task, memory that never learned the decision');
  const rc = await runAgent({ agent: 'codex', dir: c, prompt: FOLLOW_PROMPT, memory: ctl, logFile: join(out, 'c-codex-control.log'), sandbox: { stateDir: join(work, 'state-c') } });
  verdictC = await problemJson(c);
  say(`Control finished in ${rc.seconds}s. sendProblem calls ${verdictC.sendProblem}, new sendError calls ${verdictC.newSendError}, tests ${verdictC.testsPassed ? 'pass' : 'FAIL'}`);
  await savePatch(c, 'c-codex-control.patch');
}

const pass = learned.length > 0 && sawDecision && verdictB.violations === 0 && verdictB.sendProblem > 0;
say(`\n## Result: ${pass ? 'PASS' : 'FAIL'}: a decision learned in a Claude Code session was ${pass ? '' : 'NOT '}found and followed by Codex in a different session.`);
writeFileSync(join(out, 'summary.json'), JSON.stringify({ stamp, backend, datapackId: shared.datapackId ?? null, pass, learned, promoted, codexCalls, sawDecision, verdictB, verdictC, checkA: { total: checkA.total, counts: checkA.counts, testsPassed: checkA.testsPassed } }, null, 2));
writeFileSync(join(out, 'TRANSCRIPT.md'), transcript.join('\n') + '\n');
console.log(`\nOutput: ${out}`);

async function memoryFor(label: string, log: string): Promise<MemoryConfig> {
  if (backend === 'meko') {
    const dp = await seedMekoDatapack(`rulebook-learn-once-${stamp}-${label}`, { exclude: ['ADR-007'] });
    return { backend, datapackId: dp.datapackId, log };
  }
  const db = join(work, `${label}-memory.db`);
  const r = await sh('node', ['--no-warnings', join(ROOT, 'memory', 'datapack-cli.ts'), 'seed', '--exclude', 'ADR-007'], { RULEBOOK_MEMORY_DB: db });
  if (r.code !== 0) throw new Error(`datapack seed failed: ${r.stderr}`);
  return { backend, db, log };
}

async function workspace(name: string): Promise<string> {
  const dir = join(work, name);
  rmSync(dir, { recursive: true, force: true });
  cpSync(join(ROOT, 'app'), dir, { recursive: true, filter: (s) => !/[/\\](node_modules|data)([/\\]|$)/.test(s.slice(join(ROOT, 'app').length)) });
  writeFileSync(join(dir, 'CLAUDE.md'), instructions(backend, 'claude'));
  writeFileSync(join(dir, 'AGENTS.md'), instructions(backend, 'codex'));
  await sh('git', ['init', '-q', '-b', 'main'], {}, dir);
  await sh('git', ['add', '-A'], {}, dir);
  await sh('git', ['-c', 'user.email=demo@rulebook.local', '-c', 'user.name=demo', 'commit', '-qm', 'baseline'], {}, dir);
  return dir;
}

async function savePatch(dir: string, file: string): Promise<void> {
  await sh('git', ['add', '-A'], {}, dir);
  const d = await sh('git', ['diff', '--cached', 'HEAD'], {}, dir);
  writeFileSync(join(out, file), d.stdout);
}

async function problemJson(dir: string) {
  const r = await runChecks({ appDir: dir, baselineDir: join(ROOT, 'app'), runTests: true });
  const grep = await sh('grep', ['-rho', 'sendProblem(', join(dir, 'src')], {}, dir);
  return {
    sendProblem: grep.stdout.split('\n').filter(Boolean).length,
    newSendError: r.violations.filter((v: { check: string }) => v.check === 'problem-json').length,
    violations: r.counts['ADR-007'] ?? 0,
    totalViolations: r.total,
    counts: r.counts,
    testsPassed: r.testsPassed,
  };
}

// Exit explicitly: keep-alive HTTP connections to Meko would otherwise hold the process open.
process.exit(0);
