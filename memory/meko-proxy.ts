// A thin, local pass-through between a coding agent and Meko's MCP endpoint.
//
// It does three things and nothing else:
//   1. adds the Meko bearer token, so agent configs never contain it;
//   2. pins the run's datapack: every tool call uses the configured datapack_id, and tools that
//      reach other datapacks (datapack_list/search/create/..., project_*) are refused;
//   3. appends every tools/call (agent, tool, arguments, short result) to a JSONL audit log,
//      which is how the demo and the benchmark prove which agent read or wrote what.
// Requests and responses are otherwise forwarded unchanged.

import { createServer, type Server } from 'node:http';
import { appendFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { mekoConfig, type MekoConfig } from './meko-client.ts';

export interface ProxyOptions { agent: string; datapackId?: string; log?: string; meko?: MekoConfig }
export interface Proxy { url: string; close: () => Promise<void> }

// Tools that reach beyond the run's own datapack. A pinned run can't use them.
const CROSS_DATAPACK = /^(datapack_(create|delete|list|search|update)|project_.*)$/;

export async function startMekoProxy(opts: ProxyOptions): Promise<Proxy> {
  const meko = opts.meko ?? mekoConfig();
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    let body = Buffer.concat(chunks).toString('utf8');
    let call: { id: unknown; tool: string; args: Record<string, unknown>; pinned: boolean } | null = null;
    if (req.method === 'POST' && body) {
      try {
        const msg = JSON.parse(body);
        if (msg.method === 'tools/call' && msg.params?.name) {
          const args = msg.params.arguments ?? {};
          let pinned = false;
          if (opts.datapackId) {
            if (CROSS_DATAPACK.test(msg.params.name)) {
              res.writeHead(200, { 'content-type': 'application/json' });
              res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { isError: true, content: [{ type: 'text', text: `${msg.params.name} is not available here: this session is pinned to the project datapack, so just leave datapack_id empty.` }] } }));
              if (opts.log) appendFileSync(opts.log, JSON.stringify({ ts: new Date().toISOString(), agent: opts.agent, backend: 'meko', tool: msg.params.name, args: redact(args), blocked: true }) + '\n');
              return;
            }
            pinned = args.datapack_id !== opts.datapackId;
            args.datapack_id = opts.datapackId;
          }
          msg.params.arguments = args;
          body = JSON.stringify(msg);
          call = { id: msg.id, tool: msg.params.name, args, pinned };
        }
      } catch { /* not JSON: forward as is */ }
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string' && !['host', 'authorization', 'content-length', 'connection'].includes(k)) headers[k] = v;
    }
    headers.authorization = `Bearer ${meko.token}`;
    headers['user-agent'] ??= `rulebook-proxy/0.1 (${opts.agent})`;
    try {
      const upstream = await fetch(meko.url, { method: req.method, headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body });
      const text = await upstream.text();
      const out: Record<string, string> = {};
      upstream.headers.forEach((v, k) => { if (!['content-length', 'content-encoding', 'transfer-encoding', 'connection'].includes(k)) out[k] = v; });
      res.writeHead(upstream.status, out);
      res.end(text);
      if (call && opts.log) appendFileSync(opts.log, JSON.stringify({ ts: new Date().toISOString(), agent: opts.agent, backend: 'meko', tool: call.tool, args: redact(call.args), pinnedDatapack: call.pinned, ...summarise(text) }) + '\n');
    } catch (err) {
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: call?.id ?? null, error: { code: -32000, message: `Meko unreachable: ${String(err)}` } }));
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/mcp`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

// Short, log-friendly summary of a tool result: ids returned, memory texts found, token savings.
function summarise(text: string): Record<string, unknown> {
  try {
    const line = text.includes('data:') ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? text : text;
    const msg = JSON.parse(line);
    let payload: any = msg.result?.structuredContent?.result ?? msg.result?.content?.[0]?.text;
    if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch { return { result: payload.slice(0, 200) } } }
    if (!payload || typeof payload !== 'object') return {};
    const r = payload.results ?? payload;
    const out: Record<string, unknown> = {};
    if (payload.error) out.error = payload.error;
    if (r.memory) out.memories = r.memory.map((m: any) => (m.memory ?? '').slice(0, 160));
    if (r.knowledge_base) out.documents = [...new Set(r.knowledge_base.map((k: any) => (k.chunk_text ?? '').split('\n')[0].replace(/^Document: /, '')))];
    if (Array.isArray(r) && r[0]?.memory) { out.memories = r.map((m: any) => (m.memory ?? '').slice(0, 160)); out.ids = r.map((m: any) => m.id); }
    if (payload.token_savings) out.tokenSavings = payload.token_savings;
    if (payload.id && typeof payload.id === 'string') out.id = payload.id;
    return out;
  } catch {
    return {};
  }
}

function redact(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) out[k] = typeof v === 'string' && v.length > 400 ? `${v.slice(0, 400)}…` : v;
  return out;
}
