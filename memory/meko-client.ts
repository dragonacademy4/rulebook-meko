// Minimal MCP client for Meko's streamable HTTP endpoint (local OSS or Meko Cloud).
//
//   MEKO_URL    default http://127.0.0.1:7777/mcp (Cloud: https://mcp.mekodata.ai/mcp)
//   MEKO_TOKEN  bearer token (local: `meko token`; Cloud: an mko_tkn_ API key). Never logged.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './paths.ts';

export interface MekoConfig { url: string; token: string }

export function mekoConfig(): MekoConfig {
  const url = process.env.MEKO_URL ?? readSetting('url') ?? 'http://127.0.0.1:7777/mcp';
  const token = process.env.MEKO_TOKEN ?? readTokenFile();
  if (!token) throw new Error('Meko token not set: export MEKO_TOKEN or run bin/meko-local start');
  return { url, token };
}

// bin/meko-local writes .rulebook/meko.json ({ url, tokenFile }) so every script finds the local server.
function readSetting(key: 'url' | 'tokenFile'): string | undefined {
  const f = join(repoRoot, '.rulebook', 'meko.json');
  if (!existsSync(f)) return undefined;
  return JSON.parse(readFileSync(f, 'utf8'))[key];
}

function readTokenFile(): string | undefined {
  const f = process.env.MEKO_TOKEN_FILE ?? readSetting('tokenFile');
  return f && existsSync(f) ? readFileSync(f, 'utf8').trim() : undefined;
}

export class MekoClient {
  private nextId = 1;
  private sessionId: string | null = null;
  private ready: Promise<void> | null = null;
  readonly config: MekoConfig;

  constructor(config: MekoConfig = mekoConfig()) {
    this.config = config;
  }

  headers(): Record<string, string> {
    const h: Record<string, string> = {
      authorization: `Bearer ${this.config.token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'user-agent': 'rulebook/0.1 (+https://github.com/dragonacademy4/rulebook-meko)',
    };
    if (this.sessionId) h['mcp-session-id'] = this.sessionId;
    return h;
  }

  private async rpc(method: string, params?: unknown, notify = false): Promise<any> {
    const body: Record<string, unknown> = { jsonrpc: '2.0', method };
    if (params !== undefined) body.params = params;
    if (!notify) body.id = this.nextId++;
    const res = await fetch(this.config.url, { method: 'POST', headers: this.headers(), body: JSON.stringify(body) });
    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;
    if (notify) return null;
    if (!res.ok) throw new Error(`Meko ${method}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    const text = await res.text();
    const msg = parseBody(res.headers.get('content-type') ?? '', text);
    if (msg.error) throw new Error(`Meko ${method}: ${msg.error.message ?? JSON.stringify(msg.error)}`);
    return msg.result;
  }

  info: { name: string; version: string } | null = null;

  async serverInfo(): Promise<{ name: string; version: string } | null> {
    await this.init();
    return this.info;
  }

  private init(): Promise<void> {
    this.ready ??= (async () => {
      const r = await this.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'rulebook', version: '0.1.0' } });
      this.info = r.serverInfo ?? null;
      await this.rpc('notifications/initialized', undefined, true);
    })();
    return this.ready;
  }

  async listTools(): Promise<Array<{ name: string; description?: string }>> {
    await this.init();
    return (await this.rpc('tools/list')).tools;
  }

  // Calls a Meko tool and returns its parsed JSON payload (or raw text when it isn't JSON).
  async call(name: string, args: Record<string, unknown>): Promise<any> {
    await this.init();
    const result = await this.rpc('tools/call', { name, arguments: args });
    const text = (result.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
    if (result.isError) throw new Error(`Meko tool ${name}: ${text.slice(0, 500)}`);
    // Meko puts its payload in structuredContent.result as a JSON string.
    let payload: any = result.structuredContent?.result ?? result.structuredContent ?? text;
    if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch { /* plain text */ } }
    if (payload && typeof payload === 'object' && typeof payload.error === 'string') throw new Error(`Meko tool ${name}: ${payload.error}: ${payload.detail ?? ''}`);
    return payload;
  }
}

function parseBody(contentType: string, text: string): any {
  if (contentType.includes('text/event-stream')) {
    const data = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean);
    for (const d of data.reverse()) {
      const m = JSON.parse(d);
      if ('result' in m || 'error' in m) return m;
    }
    throw new Error('Meko: no JSON-RPC response in event stream');
  }
  return JSON.parse(text);
}
