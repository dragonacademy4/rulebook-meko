// Builds the project's Meko datapack from standards/.
//
// Each rule and ADR is uploaded to the datapack's knowledge base as its own markdown document,
// so context_search returns the exact rule text. Decisions agents learn later arrive as Meko
// memories (memory_add) and can be promoted into the knowledge base (memory_promote).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDatapack } from './datapack.ts';
import { standardsDir } from './paths.ts';
import { MekoClient } from './meko-client.ts';

export interface SeedResult { datapackId: string; name: string; documents: string[]; seconds: number }

// layout 'v1': knowledge-base documents only (one per standard + an overview).
// layout 'v2': v1 plus one short Meko memory per standard. Measured on 4 Dec 2026: with v1,
// context_search often ranked other documents above ADR-007; memories come back in their own bucket.
export type DatapackLayout = 'v1' | 'v2';

export async function seedMekoDatapack(name: string, opts: { exclude?: string[]; client?: MekoClient; layout?: DatapackLayout } = {}): Promise<SeedResult> {
  const started = Date.now();
  const m = opts.client ?? new MekoClient();
  const exclude = new Set((opts.exclude ?? []).map((s) => s.toUpperCase()));
  const entries = buildDatapack(standardsDir).filter((e) => !exclude.has(e.id.toUpperCase()));

  const setup = await m.call('conversation_create', { agent_id: 'rulebook:datapack', title: `create ${name}` });
  const dp = await m.call('datapack_create', { name, conversation_id: setup.id });
  const datapackId: string = dp.datapack_id;
  await m.call('datapack_update', {
    datapack_id: datapackId, conversation_id: setup.id,
    description: 'Oakfield Kids Club booking API: coding standards, architecture decisions and conventions shared by every coding agent (Rulebook).',
  });
  const conv = await m.call('conversation_create', { datapack_id: datapackId, agent_id: 'rulebook:datapack', title: 'Load standards' });

  // One document per entry, written to a temp folder so Meko can read it by path.
  const tmp = mkdtempSync(join(tmpdir(), 'rulebook-dp-'));
  const keys: string[] = [];
  try {
    for (const e of entries) {
      const file = join(tmp, `${e.id}-${e.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.md`);
      writeFileSync(file, `# ${e.id} ${e.title}\n\nTags: ${e.tags.join(', ')}\nSource: ${e.source}\n\n${e.body.replace(/^#\s.*\n+/, '')}\n`);
      const up = await m.call('knowledgebase_upload_file', { path: file, conversation_id: conv.id, datapack_id: datapackId, agent_id: 'rulebook:datapack' });
      keys.push(up.document_key);
    }
    // Plus one overview document: every standard's id, title and rule lines, so a broad
    // "what are our conventions?" search gets the whole picture in one hit.
    const overview = join(tmp, '00-overview-every-standard-in-brief.md');
    writeFileSync(overview, overviewDoc(entries));
    const ov = await m.call('knowledgebase_upload_file', { path: overview, conversation_id: conv.id, datapack_id: datapackId, agent_id: 'rulebook:datapack' });
    keys.push(ov.document_key);
    // Wait until every document is indexed.
    for (const key of keys) {
      for (let i = 0; i < 60; i++) {
        const st = await m.call('knowledgebase_document_status', { document_key: key, conversation_id: conv.id, datapack_id: datapackId });
        const state = st.state ?? st.document?.state ?? st.status;
        if (state === 'completed') break;
        if (state === 'failed' || state === 'oversized') throw new Error(`indexing ${key} ${state}`);
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  if ((opts.layout ?? 'v1') === 'v2') {
    for (const e of entries) {
      await m.call('memory_add', { text: memoryLine(e), conversation_id: conv.id, datapack_id: datapackId, agent_id: 'rulebook:datapack', metadata: { standard: e.id } });
    }
  }
  return { datapackId, name, documents: entries.map((e) => e.id), seconds: Math.round((Date.now() - started) / 100) / 10 };
}

export function overviewDoc(entries: Array<{ id: string; title: string; body: string }>): string {
  const lines = ['# Overview: every project standard in brief', '', 'Coding standards and architecture decisions for the Oakfield Kids Club booking API. Search for a standard id (e.g. R01) for its full text and reasons.', ''];
  for (const e of entries) {
    lines.push(`## ${e.id} ${e.title}`);
    const rules = e.body.split('\n').filter((l) => /^\s*-\s/.test(l) || /^\*\*Decision:\*\*/.test(l));
    lines.push(...rules.map((l) => l.replace(/^\*\*Decision:\*\*\s*/, '- ')), '');
  }
  return lines.join('\n');
}

// One line per standard: id, title and its rules, short enough to be one memory.
export function memoryLine(e: { id: string; title: string; body: string }): string {
  const rules = e.body.split('\n').filter((l) => /^\s*-\s/.test(l) || /^\*\*Decision:\*\*/.test(l))
    .map((l) => l.replace(/^\s*-\s*/, '').replace(/^\*\*Decision:\*\*\s*/, '').trim());
  return `Project standard ${e.id} (${e.title}): ${rules.join(' ')}`.slice(0, 1200);
}

export async function deleteMekoDatapack(datapackId: string, client = new MekoClient()): Promise<void> {
  const c = await client.call('conversation_create', { agent_id: 'rulebook:datapack', title: 'cleanup' });
  await client.call('datapack_delete', { datapack_id: datapackId, conversation_id: c.id });
}

export async function listMekoDatapacks(client = new MekoClient()): Promise<Array<{ id: string; name: string }>> {
  const c = await client.call('conversation_create', { agent_id: 'rulebook:datapack', title: 'list' });
  const r = await client.call('datapack_list', { conversation_id: c.id, limit: 100 });
  const items = r.datapacks ?? r.results ?? r;
  return (Array.isArray(items) ? items : []).map((d: any) => ({ id: d.datapack_id ?? d.id, name: d.name ?? d.datapack_name }));
}
