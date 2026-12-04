// Runs a real coding agent (Claude Code or Codex CLI) headless in a directory,
// optionally connected to the shared memory over MCP. Used by bench/, demo/.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMekoProxy, type Proxy } from '../memory/meko-proxy.ts';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MCP_SERVER = join(ROOT, 'memory', 'mcp-server.ts');

export type Agent = 'claude' | 'codex';

export interface MemoryConfig {
  backend: 'local' | 'meko';
  db?: string;              // local backend: SQLite file
  datapackId?: string;      // meko backend: the datapack this run uses
  log?: string;             // JSONL audit log of every memory tool call
}

export interface AgentRun {
  agent: Agent;
  dir: string;
  prompt: string;
  memory: MemoryConfig | null;
  sessionId?: string | null;
  model?: string;
  timeoutMs?: number;
  logFile?: string;
  // Run the agent inside bubblewrap: it sees only its own workspace in /tmp, not this repo,
  // not other runs, and gets private Claude/Codex session folders (kept in `stateDir`).
  sandbox?: { stateDir: string };
}

export interface AgentOut { code: number; sessionId: string | null; text: string; usage: Record<string, number>; costUsd: number | null; seconds: number }

export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5';

export async function runAgent(run: AgentRun): Promise<AgentOut> {
  const started = Date.now();
  // Meko: the agent talks to Meko through a local logging pass-through (memory/meko-proxy.ts).
  const proxy = run.memory?.backend === 'meko'
    ? await startMekoProxy({ agent: run.agent, datapackId: run.memory.datapackId, log: run.memory.log })
    : null;
  try {
    const out = run.agent === 'claude' ? await runClaude(run, proxy) : await runCodex(run, proxy);
    return { ...out, seconds: Math.round((Date.now() - started) / 1000) };
  } finally {
    await proxy?.close();
  }
}

function memoryEnv(agent: Agent, m: MemoryConfig): Record<string, string> {
  const env: Record<string, string> = { RULEBOOK_AGENT: agent, RULEBOOK_MEMORY_BACKEND: m.backend };
  if (m.db) env.RULEBOOK_MEMORY_DB = m.db;
  if (m.log) env.RULEBOOK_MEMORY_LOG = m.log;
  return env;
}

async function runClaude(run: AgentRun, proxy: Proxy | null): Promise<Omit<AgentOut, 'seconds'>> {
  const servers = proxy
    ? { meko: { type: 'http', url: proxy.url } }
    : run.memory ? { rulebook: { command: 'node', args: ['--no-warnings', MCP_SERVER], env: memoryEnv('claude', run.memory) } } : {};
  const cfgFile = `${run.dir.replace(/[/\\]+$/, '')}.mcp.json`;
  writeFileSync(cfgFile, JSON.stringify({ mcpServers: servers }));
  const a = ['-p', run.prompt, '--model', run.model ?? DEFAULT_CLAUDE_MODEL, '--output-format', 'json',
    '--permission-mode', 'bypassPermissions', '--strict-mcp-config', '--mcp-config', cfgFile, '--setting-sources', 'project'];
  if (run.sessionId) a.push('--resume', run.sessionId);
  const [cmd, argv] = wrap('claude', a, run, [cfgFile]);
  const r = await sh(cmd, argv, claudeEnv(), run.dir, run.timeoutMs);
  if (run.logFile) writeFileSync(run.logFile, r.stdout + '\n--- stderr ---\n' + r.stderr);
  let parsed: any = {};
  try { parsed = JSON.parse(r.stdout.trim().split('\n').pop() ?? '{}'); } catch { /* keep empty */ }
  const u = parsed.usage ?? {};
  return {
    code: r.code, sessionId: parsed.session_id ?? null, text: parsed.result ?? '', costUsd: parsed.total_cost_usd ?? null,
    usage: { inputTokens: u.input_tokens ?? 0, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0, outputTokens: u.output_tokens ?? 0, numTurns: parsed.num_turns ?? 0 },
  };
}

async function runCodex(run: AgentRun, proxy: Proxy | null): Promise<Omit<AgentOut, 'seconds'>> {
  const c = ['--disable', 'apps', '--disable', 'plugins'];
  if (run.model) c.push('-m', run.model);
  if (proxy) {
    c.push('-c', `mcp_servers.meko.url=${JSON.stringify(proxy.url)}`);
  } else if (run.memory) {
    const env = memoryEnv('codex', run.memory);
    c.push('-c', 'mcp_servers.rulebook.command="node"',
      '-c', `mcp_servers.rulebook.args=${JSON.stringify(['--no-warnings', MCP_SERVER])}`,
      '-c', `mcp_servers.rulebook.env={${Object.entries(env).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(',')}}`,
      ...codexMcpExtra());
  }
  const common = ['--skip-git-repo-check', '--ignore-user-config', '--json', '--dangerously-bypass-approvals-and-sandbox'];
  const a = run.sessionId
    ? ['exec', 'resume', ...c, ...common, run.sessionId, run.prompt]
    : ['exec', ...c, ...common, '-C', run.dir, run.prompt];
  const [cmd, argv] = wrap('codex', a, run, []);
  const r = await sh(cmd, argv, {}, run.dir, run.timeoutMs);
  if (run.logFile) writeFileSync(run.logFile, r.stdout + '\n--- stderr ---\n' + r.stderr);
  let id: string | null = null;
  let text = '';
  const usage: Record<string, number> = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
  for (const line of r.stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let ev: any;
    try { ev = JSON.parse(line); } catch { continue; }
    if (ev.thread_id) id = ev.thread_id;
    if (ev.type === 'item.completed' && ev.item?.type === 'agent_message') text = ev.item.text ?? text;
    if (ev.type === 'turn.completed' && ev.usage) {
      usage.inputTokens += ev.usage.input_tokens ?? 0;
      usage.cachedInputTokens += ev.usage.cached_input_tokens ?? 0;
      usage.outputTokens += ev.usage.output_tokens ?? 0;
      usage.reasoningTokens += ev.usage.reasoning_output_tokens ?? 0;
    }
  }
  return { code: r.code, sessionId: id ?? run.sessionId ?? null, text, usage, costUsd: null };
}

// Wraps a command in bubblewrap when the run asks for a sandbox. The whole filesystem stays
// visible read-write (the agents need their CLIs, auth and node), except:
//   /tmp                     -> empty, plus only this run's workspace and its MCP config
//   this repo (ROOT)         -> empty, except memory/ read-only (hides standards and every past result)
//   ~/cloud-work             -> empty when it exists (the build machine's projects folder)
//   ~/.claude/projects       -> this run's own folder (Claude session transcripts, for --resume)
//   ~/.codex/sessions        -> this run's own folder (Codex session files, for resume)
// Network is shared, so the agent still reaches its model API and the local Meko proxy.
function wrap(cmd: string, argv: string[], run: AgentRun, extraFiles: string[]): [string, string[]] {
  if (!run.sandbox) return [cmd, argv];
  if (process.platform !== 'linux') throw new Error('The agent sandbox needs Linux with bubblewrap (apt install bubblewrap). Agent runs are not supported on this platform.');
  const home = homedir();
  const claudeProjects = join(run.sandbox.stateDir, 'claude-projects');
  const codexSessions = join(run.sandbox.stateDir, 'codex-sessions');
  mkdirSync(claudeProjects, { recursive: true });
  mkdirSync(codexSessions, { recursive: true });
  const b = ['--die-with-parent', '--bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
    '--tmpfs', '/tmp', '--bind', run.dir, run.dir,
    // Hide this repo wherever it is cloned (standards, results, demo output), plus ~/cloud-work on
    // the build machine. memory/ comes back read-only for the offline stdio memory server.
    ...(existsSync(join(home, 'cloud-work')) ? ['--tmpfs', join(home, 'cloud-work')] : []),
    ...(ROOT.startsWith(join(home, 'cloud-work') + '/') ? [] : ['--tmpfs', ROOT]),
    '--ro-bind', join(ROOT, 'memory'), join(ROOT, 'memory'),
    '--bind', claudeProjects, join(home, '.claude', 'projects'),
    '--bind', codexSessions, join(home, '.codex', 'sessions')];
  for (const f of extraFiles) b.push('--ro-bind', f, f);
  // The offline stdio memory server runs inside the sandbox, so its database and call log must be visible.
  if (run.memory?.backend === 'local') {
    for (const f of [run.memory.db, run.memory.log]) {
      if (!f) continue;
      const d = dirname(f);
      mkdirSync(d, { recursive: true });
      b.push('--bind', d, d);
    }
  }
  return ['bwrap', [...b, '--chdir', run.dir, cmd, ...argv]];
}

// Runs checks/ in a child process, so a long test run never blocks the Meko proxies
// that live in this process.
export async function checkApp(appDir: string, baselineDir: string): Promise<any> {
  const r = await sh('node', ['--no-warnings', join(ROOT, 'checks', 'cli.ts'), '--app', appDir, '--baseline', baselineDir, '--run-tests', '--json'], {}, ROOT, 10 * 60_000);
  try { return JSON.parse(r.stdout); } catch { throw new Error(`checks failed: ${r.stderr.slice(0, 500)}`); }
}

// Extra codex flags needed for MCP tools to run unattended (see agents/README.md).
function codexMcpExtra(): string[] {
  const f = join(ROOT, 'agents', 'codex-mcp-extra.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
}

// Claude Code's OAuth token for headless runs. Read from the machine's private env file, never logged.
function claudeEnv(): Record<string, string> {
  const f = process.env.RULEBOOK_CLAUDE_ENV ?? join(process.env.HOME ?? '', '.config', 'dylan-projects', 'claude.env');
  const env: Record<string, string> = {};
  if (!existsSync(f)) return env;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return env;
}

// The project instructions file each agent reads (CLAUDE.md for Claude Code, AGENTS.md for Codex).
// layout 'v2' adds per-topic search guidance (see memory/meko-datapack.ts for the datapack side).
export function instructions(memory: 'none' | 'local' | 'meko', agent: Agent = 'claude', layout: 'v1' | 'v2' = 'v1'): string {
  const lines = [
    '# Oakfield Kids Club booking API',
    '',
    'Booking service for a children\'s activity club. Node 22 + TypeScript (run directly by Node\'s type stripping) + node:sqlite. No build step.',
    '',
    '- Source: `src/` (routes in `src/routes/`, helpers in `src/lib/`)',
    '- Schema: `migrations/`',
    '- Tests: `test/`, run with `npm test`',
    '',
  ];
  if (memory === 'meko') {
    const agentId = `${agent === 'claude' ? 'claude_code' : 'codex'}:oakfield`;
    lines.push(
      '## Project memory (Meko)',
      '',
      'This project\'s coding standards, architecture decisions and conventions live in our shared Meko datapack (the `meko` MCP server), not in this repo. Every coding agent on the team uses the same datapack.',
      '',
      `- First call \`conversation_create\` with agent_id \`${agentId}\`, and pass its id as \`conversation_id\` (and the same agent_id) on every Meko call.`,
      '- Before you design or change code, `context_search` the topics your task touches and follow what it returns.',
      ...(layout === 'v2' ? ['- Search once per topic, not one combined query: for example errors, money, dates, logging and personal data, database and migrations, IDs, validation, naming, tests. Broad combined queries miss standards.'] : []),
      '- If the user makes a new decision about how the project is built, save it with `memory_add` so the other agents follow it.',
      '',
    );
  } else if (memory === 'local') {
    lines.push(
      '## Project memory',
      '',
      'This project\'s coding standards, architecture decisions and conventions live in the shared project memory (the `rulebook` MCP server), not in this repo. Before you design or change code, search it for the topics your task touches and follow what it says. If the user makes a new decision about how the project is built, record it with `remember`.',
      '',
    );
  }
  return lines.join('\n');
}

export function sh(cmd: string, a: string[], env: Record<string, string> = {}, cwd = ROOT, timeout = 15 * 60_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((res) => {
    // Own process group, so a timeout kills the agent and everything it started (test servers, MCP servers).
    const p = spawn(cmd, a, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let stdout = '';
    let stderr = '';
    let done = false;
    const finish = (code: number) => { if (done) return; done = true; clearTimeout(t); res({ code, stdout, stderr }); };
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    const t = setTimeout(() => {
      stderr += '\n[rulebook] timeout, killed';
      try { process.kill(-p.pid!, 'SIGKILL'); } catch { p.kill('SIGKILL'); }
      setTimeout(() => finish(-9), 5000);
    }, timeout);
    p.on('error', (err) => { stderr += String(err); });
    p.on('close', (code) => finish(code ?? -1));
  });
}

export function readJsonl(file: string): any[] {
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}
