// MemoryStore backed by a Meko datapack, for tools that speak the Rulebook memory interface
// (bin/datapack export, the rulebook MCP server with RULEBOOK_MEMORY_BACKEND=meko).
// Coding agents themselves connect to Meko's own MCP tools directly (see agents/README.md).
//
//   MEKO_DATAPACK_ID  the datapack to use (required)

import { MekoClient } from './meko-client.ts';
import type { MemoryEntry, MemoryInput, MemoryStore } from './store.ts';

export class MekoStore implements MemoryStore {
  private client: MekoClient;
  private datapackId: string;
  private conversation: Promise<string> | null = null;

  constructor(datapackId = process.env.MEKO_DATAPACK_ID ?? '', client?: MekoClient) {
    if (!datapackId) throw new Error('MekoStore needs MEKO_DATAPACK_ID');
    this.datapackId = datapackId;
    this.client = client ?? new MekoClient();
  }

  // Meko scopes calls to a conversation; one per store instance.
  private conv(): Promise<string> {
    this.conversation ??= this.client.call('conversation_create', { datapack_id: this.datapackId, agent_id: 'rulebook:store', title: 'Rulebook memory store' }).then((c) => c.id);
    return this.conversation;
  }

  private base(extra: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.conv().then((id) => ({ datapack_id: this.datapackId, conversation_id: id, agent_id: 'rulebook:store', ...extra }));
  }

  async search(query: string, limit = 5): Promise<MemoryEntry[]> {
    const r = await this.client.call('context_search', await this.base({ query, limit }));
    const kb = (r.results?.knowledge_base ?? []).map((k: any) => fromChunk(k));
    const mem = (r.results?.memory ?? []).map((m: any) => fromMemory(m));
    return [...mem, ...kb].slice(0, limit);
  }

  async get(id: string): Promise<MemoryEntry | null> {
    try {
      const m = await this.client.call('memory_get_by_id', await this.base({ memory_id: id }));
      return m ? fromMemory(m.memory ? m : m.result ?? m) : null;
    } catch {
      return null;
    }
  }

  async list(): Promise<MemoryEntry[]> {
    const r = await this.client.call('memory_get_all', await this.base({}));
    const items = r.results ?? r.memories ?? r;
    return (Array.isArray(items) ? items : []).map(fromMemory);
  }

  async write(entry: MemoryInput): Promise<MemoryEntry> {
    const text = `${entry.title}: ${entry.body}`;
    const r = await this.client.call('memory_add', await this.base({ text, metadata: { kind: entry.kind, tags: entry.tags ?? [], title: entry.title } }));
    const added = (r.results ?? [])[0] ?? {};
    return { id: added.id ?? '', kind: entry.kind, title: entry.title, tags: entry.tags ?? [], body: entry.body, source: 'meko', createdAt: new Date().toISOString(), author: entry.author ?? 'rulebook' };
  }

  async remove(id: string): Promise<boolean> {
    await this.client.call('memory_delete_by_id', await this.base({ memory_id: id }));
    return true;
  }
}

function fromMemory(m: any): MemoryEntry {
  const text: string = m.memory ?? m.text ?? '';
  return {
    id: m.id ?? '', kind: m.metadata?.kind ?? 'decision', title: m.metadata?.title ?? text.slice(0, 80), tags: m.metadata?.tags ?? [],
    body: text, source: 'meko:memory', createdAt: m.created_at ?? '', author: m.metadata?.meko_agent_id ?? 'meko',
  };
}

function fromChunk(k: any): MemoryEntry {
  const text: string = k.chunk_text ?? '';
  const title = (text.split('\n')[0] ?? '').replace(/^Document:\s*/, '');
  return { id: k.document_id ?? k.id ?? '', kind: 'rule', title, tags: [], body: text, source: 'meko:knowledge_base', createdAt: '', author: 'standards' };
}
