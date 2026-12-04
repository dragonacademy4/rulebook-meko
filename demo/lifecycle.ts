// One feature from design to merged code, with two different agents sharing one memory.
//
//   design (Claude Code) -> implement (Codex CLI) -> test + checks -> review (Claude Code, fresh session)
//   -> fix (Codex, same session) if needed -> merge to main (only if approved, clean and green)
//
//   node --no-warnings demo/lifecycle.ts [--backend local|meko] [--max-fix 2]

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runChecks } from '../checks/index.ts';
import { ROOT, instructions, readJsonl, runAgent, sh, type MemoryConfig } from '../agents/lib.ts';
import { seedMekoDatapack } from '../memory/meko-datapack.ts';
import { MekoTrace } from '../memory/meko-trace.ts';

const argv = process.argv.slice(2);
const opt = (k: string, d: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const backend = opt('backend', 'meko') as 'local' | 'meko';
const maxFix = Number(opt('max-fix', '2'));
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const out = join(ROOT, 'demo', 'output', `lifecycle-${stamp}`);
const dir = join('/tmp/rulebook-lifecycle', stamp, 'repo');
const sandbox = { stateDir: join('/tmp/rulebook-lifecycle', stamp, 'state') };
mkdirSync(out, { recursive: true });

const FEATURE = 'promo-codes';
const BRANCH = `feature/${FEATURE}`;
const REQUEST = 'Promo codes. Staff create a promo code (e.g. SPRING10) that gives either a percentage off or a fixed amount off, with an expiry date and a maximum number of uses. A parent can apply a code when booking. Expired, used-up or unknown codes are refused with a clear reason.';

const log: string[] = [];
const say = (s: string) => { console.log(s); log.push(s); };
const git = (...a: string[]) => sh('git', ['-c', 'user.email=lifecycle@rulebook.local', '-c', 'user.name=rulebook-lifecycle', ...a], {}, dir);

// Shared memory with the full standards: one Meko datapack used by both agents (or the local stand-in).
const memLog = join(out, 'memory-log.jsonl');
let memory: MemoryConfig;
let trace: MekoTrace | null = null;
if (backend === 'meko') {
  const dp = await seedMekoDatapack(`rulebook-lifecycle-${stamp}`);
  memory = { backend, datapackId: dp.datapackId, log: memLog };
  // The whole lifecycle is also recorded in the datapack as one conversation (Meko's decision trace).
  trace = new MekoTrace(dp.datapackId);
  await trace.start(`Lifecycle: ${FEATURE}`, { branch: `feature/${FEATURE}`, stamp });
} else {
  const memDb = join(out, 'memory.db');
  const seed = await sh('node', ['--no-warnings', join(ROOT, 'memory', 'datapack-cli.ts'), 'seed'], { RULEBOOK_MEMORY_DB: memDb });
  if (seed.code !== 0) throw new Error(seed.stderr);
  memory = { backend, db: memDb, log: memLog };
}

rmSync(dir, { recursive: true, force: true });
cpSync(join(ROOT, 'app'), dir, { recursive: true, filter: (s) => !/[/\\](node_modules|data)([/\\]|$)/.test(s.slice(join(ROOT, 'app').length)) });
writeFileSync(join(dir, 'CLAUDE.md'), instructions(backend, 'claude'));
writeFileSync(join(dir, 'AGENTS.md'), instructions(backend, 'codex'));
await git('init', '-q', '-b', 'main');
await git('add', '-A');
await git('commit', '-qm', 'Baseline: Oakfield Kids Club booking API');
await git('checkout', '-qb', BRANCH);
say(`# Lifecycle: ${FEATURE} (${stamp}), memory backend ${backend}${memory.datapackId ? ` (Meko datapack ${memory.datapackId})` : ''}`);

// 1. Design: Claude Code.
say('\n## 1. Design (Claude Code)');
const design = await runAgent({
  agent: 'claude', dir, memory, sandbox, logFile: join(out, '1-design.log'),
  prompt: `Write a short design note for this feature in docs/design/${FEATURE}.md. Do not write any code yet.\n\nFeature: ${REQUEST}\n\nThe note should cover endpoints, request/response shapes, storage (migration), rules and edge cases, error responses and the tests needed. Check the project memory first so the design follows our standards, and cite the standard ids you relied on.`,
});
const designFile = join(dir, 'docs', 'design', `${FEATURE}.md`);
say(`Design note written: ${existsSync(designFile) ? 'yes' : 'NO'} (${design.seconds}s). Memory calls: ${calls('claude')}`);
await git('add', '-A');
await git('commit', '-qm', `Design note: ${FEATURE}`);
const designText = existsSync(designFile) ? readFileSync(designFile, 'utf8') : '';
await traceStep('claude_code:oakfield', `Design: ${REQUEST}`, designText || design.text, `Design note written after consulting shared memory: ${calls('claude')}`, ['Search shared memory for relevant standards', 'Write docs/design note citing standard ids', 'Commit on feature branch'], design.usage, 'claude-sonnet-5-5');
if (trace && designText) await trace.artifact(`design-${FEATURE}.md`, designText);

// 2. Implement: Codex CLI.
say('\n## 2. Implement (Codex CLI)');
let impl = await runAgent({
  agent: 'codex', dir, memory, sandbox, logFile: join(out, '2-implement.log'),
  prompt: `Implement the feature described in docs/design/${FEATURE}.md. Follow the design note and the project's standards. When you're finished, \`npm test\` must pass. Do not commit.`,
});
let codexSession = impl.sessionId;
say(`Codex finished (${impl.seconds}s, exit ${impl.code}). Memory calls: ${calls('codex')}`);
await git('add', '-A');
await git('commit', '-qm', `Implement ${FEATURE}`);
const implStat = (await git('diff', '--stat', 'HEAD~1', 'HEAD')).stdout.trim();
await traceStep('codex:oakfield', `Implement docs/design/${FEATURE}.md`, `${impl.text}\n\n${implStat}`, `Implemented from the design note; memory calls: ${calls('codex')}`, ['Read design note', 'Search shared memory', 'Write migration, route, tests', 'Run npm test'], impl.usage, 'codex default');

// 3-5. Verify, review, fix loop.
let approved = false;
let check = await runChecks({ appDir: dir, baselineDir: join(ROOT, 'app'), runTests: true });
let round = 0;
const reviews: Array<{ round: number; verdict: string; comments: unknown[]; checks: number; tests: boolean | null }> = [];
while (true) {
  say(`\n## 3. Verify (round ${round}): ${check.total} standards violations, tests ${check.testsPassed ? 'pass' : 'FAIL'}`);
  say('\n## 4. Review (Claude Code, fresh session)');
  const diff = (await sh('git', ['diff', 'main...HEAD', '--', '.', ':(exclude)docs/design'], {}, dir)).stdout;
  writeFileSync(join(out, `diff-round${round}.patch`), diff);
  const review = await runAgent({
    agent: 'claude', dir, memory, sandbox, logFile: join(out, `4-review-round${round}.log`),
    prompt: `You are reviewing a pull request on branch ${BRANCH} in this repo. Run \`git diff main...HEAD\` to see it, and read docs/design/${FEATURE}.md. Check it against the project's standards in the project memory (search it for every topic the change touches) and against the design. Do not edit any files.\n\nReply with ONLY a JSON object, no prose: {"verdict": "approve" | "changes", "comments": [{"file": "...", "line": 0, "standard": "R01|ADR-007|design|bug", "comment": "..."}]}. Approve only if there are no real problems.`,
  });
  const parsed = parseReview(review.text);
  reviews.push({ round, verdict: parsed.verdict, comments: parsed.comments, checks: check.total, tests: check.testsPassed });
  say(`Reviewer verdict: ${parsed.verdict} with ${parsed.comments.length} comments (${review.seconds}s)`);
  await traceStep('claude_code:oakfield', `Review round ${round} (checks: ${check.total} violations, tests ${check.testsPassed ? 'pass' : 'fail'})`, JSON.stringify(parsed, null, 2), `Reviewed git diff main...HEAD against shared-memory standards and the design note`, ['Read diff and design note', 'Search shared memory for each touched topic', 'Return verdict JSON'], review.usage, 'claude-sonnet-5-5');
  if (trace) await trace.artifact(`review-round${round}.json`, JSON.stringify(parsed, null, 2), 'application/json');
  for (const c of parsed.comments) say(`- ${c.file}:${c.line} [${c.standard}] ${c.comment}`);
  approved = parsed.verdict === 'approve' && check.total === 0 && check.testsPassed === true;
  if (approved || round >= maxFix || !codexSession) break;
  round++;
  say(`\n## 5. Fix (Codex, same session, round ${round})`);
  const problems = [
    ...check.violations.map((v: any) => `- [${v.rule}] ${v.file}:${v.line} ${v.message}`),
    ...(check.testsPassed === false ? ['- `npm test` is failing.'] : []),
    ...parsed.comments.map((c) => `- [review ${c.standard}] ${c.file}:${c.line} ${c.comment}`),
  ];
  impl = await runAgent({
    agent: 'codex', dir, memory, sandbox, sessionId: codexSession, logFile: join(out, `5-fix-round${round}.log`),
    prompt: `Code review and the automated checks asked for these changes:\n${problems.join('\n')}\n\nPlease address them. \`npm test\` must pass. Do not commit.`,
  });
  codexSession = impl.sessionId ?? codexSession;
  await traceStep('codex:oakfield', `Fix round ${round}`, impl.text, `Addressed:\n${problems.join('\n')}`, ['Apply review comments', 'Fix check violations', 'Re-run npm test'], impl.usage, 'codex default');
  await git('add', '-A');
  await git('commit', '-qm', `Address review round ${round}`, '--allow-empty');
  check = await runChecks({ appDir: dir, baselineDir: join(ROOT, 'app'), runTests: true });
}

// 6. Merge.
say('\n## 6. Merge');
if (approved) {
  await git('checkout', '-q', 'main');
  const m = await git('merge', '--no-ff', '-q', '-m', `Merge ${BRANCH}: ${FEATURE}`, BRANCH);
  say(m.code === 0 ? `Merged ${BRANCH} into main.` : `Merge failed: ${m.stderr}`);
  approved = m.code === 0;
} else {
  say(`Not merged: approved=${reviews.at(-1)?.verdict}, violations=${check.total}, tests=${check.testsPassed}.`);
}
const history = (await git('log', '--oneline', '--graph', '--all')).stdout;
await traceStep('rulebook:lifecycle', 'Merge gate', approved ? `Merged ${BRANCH} into main` : 'Not merged', `Gate: reviewer approve AND 0 standards violations AND npm test passing. Final: verdict ${reviews.at(-1)?.verdict}, violations ${check.total}, tests ${check.testsPassed}`, ['Check gate', approved ? 'git merge --no-ff' : 'Stop']);
const mekoMetrics = trace ? await trace.metrics() : null;
say('\n```\n' + history.trim() + '\n```');
await sh('git', ['bundle', 'create', join(out, 'lifecycle.bundle'), '--all'], {}, dir);
if (existsSync(designFile)) cpSync(designFile, join(out, `design-${FEATURE}.md`));
writeFileSync(join(out, 'summary.json'), JSON.stringify({ stamp, backend, merged: approved, rounds: round, reviews, finalChecks: { total: check.total, counts: check.counts, testsPassed: check.testsPassed }, mekoTraceConversation: trace?.conversationId ?? null, mekoMetrics, memoryCalls: readJsonl(memLog) }, null, 2));
writeFileSync(join(out, 'LIFECYCLE.md'), log.join('\n') + '\n');
if (trace) await trace.artifact('LIFECYCLE.md', log.join('\n') + '\n');
say(`\nResult: ${approved ? 'PASS (merged)' : 'NOT MERGED'}. Output: ${out}`);

async function traceStep(agent: string, input: string, output: string, reasoning: string, plan: string[], usage?: Record<string, number>, model?: string): Promise<void> {
  if (!trace) return;
  const inTok = (usage?.inputTokens ?? 0) + (usage?.cacheReadTokens ?? 0) + (usage?.cacheWriteTokens ?? 0);
  await trace.step({ agent, input, output, reasoning, plan, metadata: usage ? { inputTokens: inTok, outputTokens: usage.outputTokens ?? 0, model } : {} });
  if (usage && model) await trace.tokens(input.slice(0, 60), model, inTok, usage.outputTokens ?? 0);
}

function calls(agent: string): string {
  const cs = readJsonl(memLog).filter((c) => c.agent === agent);
  return cs.length ? cs.map((c) => `${c.tool}(${JSON.stringify(c.args?.query ?? c.args?.id ?? c.args?.title ?? c.args?.text ?? '').slice(0, 80)})`).join(', ') : 'none';
}

function parseReview(text: string): { verdict: string; comments: Array<{ file: string; line: number; standard: string; comment: string }> } {
  const m = text.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : text);
    return { verdict: j.verdict === 'approve' ? 'approve' : 'changes', comments: Array.isArray(j.comments) ? j.comments : [] };
  } catch {
    return { verdict: 'unparseable', comments: [{ file: '-', line: 0, standard: 'review', comment: text.slice(0, 500) }] };
  }
}


// Exit explicitly: keep-alive HTTP connections to Meko would otherwise hold the process open.
process.exit(0);
