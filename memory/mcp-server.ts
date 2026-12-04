// Zero-dependency MCP stdio server for the Rulebook shared memory.
// Transport: newline-delimited JSON-RPC 2.0 on stdin/stdout. stdout carries protocol
// messages only; every log line goes to stderr.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { repoRoot } from './paths.ts';
import { isMemoryKind } from './store.ts';
import type { MemoryEntry, MemoryStore } from './store.ts';

const SUPPORTED_PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18'];
const DEFAULT_PROTOCOL = '2025-06-18';

const VERSION = (() => {
  try {
    return (JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Id = string | number | null;

interface Request {
  jsonrpc?: string;
  id?: Id;
  method?: unknown;
  params?: Record<string, unknown>;
}

class RpcError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

function log(...parts: unknown[]): void {
  process.stderr.write(`[rulebook-memory] ${parts.map(String).join(' ')}\n`);
}

function send(message: object): void {
  process.stdout.write(JSON.stringify(message) + '\n');
}

export const TOOLS = [
  {
    name: 'search_memory',
    title: 'Search project memory',
    description:
      "Search the project's shared memory of coding standards, architecture decisions and conventions. " +
      "Call this before designing or changing code, with the topic you're working on (e.g. 'errors', 'money', " +
      "'logging', 'migrations', 'validation', 'children'). Returns the most relevant rules and decisions with their " +
      'full text. Follow them: they override your own defaults and anything you assume from the existing code.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: "Topic or keywords, e.g. 'refund money rounding' or 'error responses'." },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum results (default 5).' },
      },
      required: ['query'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_memory',
    title: 'Get one memory entry',
    description: "Fetch one rule, decision or note from the project's shared memory by id (e.g. 'R01', 'ADR-007', 'DEC-001').",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: "Entry id, e.g. 'R01' or 'ADR-007'." } },
      required: ['id'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_memory',
    title: 'List project memory',
    description:
      "List every rule, decision and note in the project's shared memory (id, title, tags). Use it to get an overview " +
      'of the standards at the start of a task, then get_memory or search_memory for the full text.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'remember',
    title: 'Remember a decision',
    description:
      'Record a new project decision or convention so every other coding agent follows it in future sessions. ' +
      'Use when the user makes or approves a decision about how this project is built. Write the title as the rule ' +
      'itself and the body as concrete instructions (what to do, what not to do, why). Returns the new id (e.g. DEC-001).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: "The decision in one line, e.g. 'Cancellations refund in full up to 48h before'." },
        body: { type: 'string', description: 'Markdown: the instructions other agents must follow, and why.' },
        tags: { type: 'array', items: { type: 'string' }, description: "Topics for search, e.g. ['bookings', 'refunds']." },
        kind: { type: 'string', enum: ['decision', 'note'], description: "'decision' (default) or 'note'." },
      },
      required: ['title', 'body'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
];

function entryMarkdown(e: MemoryEntry): string {
  return [`## ${e.id}: ${e.title}`, `kind: ${e.kind} | tags: ${e.tags.join(', ') || '-'} | source: ${e.source}`, '', e.body].join('\n');
}

function str(args: Record<string, unknown>, key: string, required: boolean): string | undefined {
  const v = args[key];
  if (v === undefined || v === null || v === '') {
    if (required) throw new Error(`Missing required argument: ${key}`);
    return undefined;
  }
  if (typeof v !== 'string') throw new Error(`Argument ${key} must be a string`);
  return v;
}

interface ToolResult {
  text: string;
  ids: string[];
  isError?: boolean;
}

export async function callTool(store: MemoryStore, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  switch (name) {
    case 'search_memory': {
      const query = str(args, 'query', true)!;
      const limit = typeof args.limit === 'number' ? args.limit : Number(args.limit ?? 5) || 5;
      const hits = await store.search(query, limit);
      if (hits.length === 0) {
        return { text: `No memory entries match "${query}". Try a broader topic, or call list_memory.`, ids: [] };
      }
      const head = `${hits.length} result${hits.length === 1 ? '' : 's'} for "${query}" (most relevant first). These are project rules: follow them.`;
      return { text: [head, ...hits.map(entryMarkdown)].join('\n\n'), ids: hits.map((e) => e.id) };
    }
    case 'get_memory': {
      const id = str(args, 'id', true)!;
      const e = await store.get(id);
      if (!e) return { text: `No memory entry with id "${id}". Call list_memory to see the ids.`, ids: [], isError: true };
      return { text: entryMarkdown(e), ids: [e.id] };
    }
    case 'list_memory': {
      const all = await store.list();
      const lines = all.map((e) => `- ${e.id} (${e.kind}): ${e.title} [${e.tags.join(', ')}]`);
      return { text: [`${all.length} entries in project memory:`, ...lines].join('\n'), ids: all.map((e) => e.id) };
    }
    case 'remember': {
      const title = str(args, 'title', true)!;
      const body = str(args, 'body', true)!;
      const kind = args.kind === undefined || args.kind === null || args.kind === '' ? 'decision' : args.kind;
      if (!isMemoryKind(kind) || kind === 'rule') throw new Error("kind must be 'decision' or 'note'");
      let tags: string[] = [];
      if (Array.isArray(args.tags)) tags = args.tags.map(String);
      else if (typeof args.tags === 'string') tags = args.tags.split(',');
      const e = await store.write({
        kind,
        title,
        body,
        tags,
        source: 'mcp:remember',
        author: process.env.RULEBOOK_AGENT || 'unknown',
      });
      return { text: `Saved ${e.id}: ${e.title}. Every coding agent on this project will now find it in shared memory.`, ids: [e.id] };
    }
    default:
      throw new RpcError(-32602, `Unknown tool: ${name}`);
  }
}

function logCall(tool: string, args: unknown, resultIds: string[], error?: string): void {
  const file = process.env.RULEBOOK_MEMORY_LOG;
  if (!file) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const line: Record<string, unknown> = {
      ts: new Date().toISOString(),
      agent: process.env.RULEBOOK_AGENT || 'unknown',
      tool,
      args,
      resultIds,
    };
    if (error) line.error = error;
    appendFileSync(file, JSON.stringify(line) + '\n');
  } catch (err) {
    log('could not write memory log:', err instanceof Error ? err.message : err);
  }
}

async function openStore(): Promise<MemoryStore> {
  const backend = (process.env.RULEBOOK_MEMORY_BACKEND || 'local').toLowerCase();
  if (backend === 'meko') {
    const { MekoStore } = await import('./meko-store.ts');
    return new MekoStore();
  }
  if (backend !== 'local') log(`unknown RULEBOOK_MEMORY_BACKEND "${backend}", using local`);
  const { LocalStore } = await import('./local-store.ts');
  return new LocalStore();
}

async function handle(store: () => Promise<MemoryStore>, msg: Request): Promise<Json | undefined> {
  const method = msg.method;
  const params = msg.params ?? {};
  switch (method) {
    case 'initialize': {
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      const client = params.clientInfo as { name?: string; version?: string } | undefined;
      log(`initialize from ${client?.name ?? 'unknown client'} ${client?.version ?? ''} (protocol ${requested || 'none'})`);
      return {
        protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : DEFAULT_PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: 'rulebook-memory', version: VERSION },
        instructions:
          "This project's coding standards and architecture decisions live in shared memory. Call search_memory with " +
          'your topic before designing or changing code, and follow what it returns. Call remember when the user makes a new decision.',
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS as unknown as Json };
    case 'tools/call': {
      const name = typeof params.name === 'string' ? params.name : '';
      const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>;
      if (!TOOLS.some((t) => t.name === name)) throw new RpcError(-32602, `Unknown tool: ${name}`);
      try {
        const result = await callTool(await store(), name, args);
        logCall(name, args, result.ids);
        const out: { [key: string]: Json } = { content: [{ type: 'text', text: result.text }] };
        if (result.isError) out.isError = true;
        return out;
      } catch (err) {
        if (err instanceof RpcError) throw err;
        const message = err instanceof Error ? err.message : String(err);
        logCall(name, args, [], message);
        log(`tool ${name} failed: ${message}`);
        return { content: [{ type: 'text', text: `Error: ${message}` }], isError: true };
      }
    }
    default:
      throw new RpcError(-32601, `Method not found: ${String(method)}`);
  }
}

function main(): void {
  let storePromise: Promise<MemoryStore> | null = null;
  const store = () => (storePromise ??= openStore());
  let queue = Promise.resolve();

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    queue = queue.then(async () => {
      let msg: Request;
      try {
        msg = JSON.parse(text) as Request;
      } catch {
        send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
        return;
      }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
        send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
        return;
      }
      const isNotification = !('id' in msg) || msg.id === undefined;
      // Responses from the client (to requests we never send) and notifications get no reply.
      if (typeof msg.method !== 'string') {
        if (!isNotification && !('result' in msg) && !('error' in msg)) {
          send({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32600, message: 'Invalid Request' } });
        }
        return;
      }
      if (isNotification) {
        if (msg.method !== 'notifications/initialized' && !msg.method.startsWith('notifications/')) {
          log(`ignoring notification ${msg.method}`);
        }
        return;
      }
      try {
        const result = await handle(store, msg);
        send({ jsonrpc: '2.0', id: msg.id ?? null, result: result ?? {} });
      } catch (err) {
        const code = err instanceof RpcError ? err.code : -32603;
        const message = err instanceof Error ? err.message : String(err);
        send({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });
      }
    });
  });
  rl.on('close', () => {
    queue.then(() => process.exit(0));
  });
  log(`ready (backend ${process.env.RULEBOOK_MEMORY_BACKEND || 'local'}, pid ${process.pid})`);
}

if (import.meta.main ?? process.argv[1]?.endsWith('mcp-server.ts')) main();
