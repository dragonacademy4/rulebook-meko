import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { repoRoot } from './paths.ts';
import { compareIds } from './local-store.ts';
import type { MemoryEntry, MemoryKind } from './store.ts';

export interface DatapackManifest {
  name: 'rulebook-standards';
  version: string;
  builtAt: string;
  count: number;
}

export interface Datapack {
  manifest: DatapackManifest;
  entries: MemoryEntry[];
}

export interface Frontmatter {
  [key: string]: string | string[] | boolean;
}

// YAML-ish frontmatter: `key: value`, `key: [a, b]`, `key: true|false`.
export function parseFrontmatter(text: string): { data: Frontmatter; body: string } {
  const src = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(src);
  if (!m) return { data: {}, body: src.trim() };
  const data: Frontmatter = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    const raw = kv[2].trim();
    if (raw.startsWith('[') && raw.endsWith(']')) {
      data[kv[1]] = raw.slice(1, -1).split(',').map(unquote).filter(Boolean);
    } else if (raw === 'true' || raw === 'false') {
      data[kv[1]] = raw === 'true';
    } else {
      data[kv[1]] = unquote(raw);
    }
  }
  return { data, body: m[2].trim() };
}

function unquote(s: string): string {
  const t = s.trim();
  return /^(['"]).*\1$/.test(t) ? t.slice(1, -1) : t;
}

function kindFor(id: string): MemoryKind {
  if (/^R\d+$/i.test(id)) return 'rule';
  if (/^(ADR|DEC)-\d+$/i.test(id)) return 'decision';
  return 'note';
}

function markdownFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...markdownFiles(full));
    else if (name.endsWith('.md') && name.toLowerCase() !== 'readme.md') out.push(full);
  }
  return out;
}

// Parse one standards file. Returns null for files without an `id` in frontmatter.
export function parseStandard(file: string, root = repoRoot): MemoryEntry | null {
  const { data, body } = parseFrontmatter(readFileSync(file, 'utf8'));
  const id = typeof data.id === 'string' ? data.id.trim() : '';
  if (!id) return null;
  const tags = Array.isArray(data.tags) ? data.tags : typeof data.tags === 'string' ? [data.tags] : [];
  return {
    id,
    kind: kindFor(id),
    title: typeof data.title === 'string' ? data.title : id,
    tags: tags.map((t) => t.toLowerCase()),
    body,
    source: relative(root, file).split(sep).join('/'),
    createdAt: statSync(file).mtime.toISOString(),
    author: 'standards',
  };
}

export function buildDatapack(standardsDir: string, root = repoRoot): MemoryEntry[] {
  return markdownFiles(standardsDir)
    .map((f) => parseStandard(f, root))
    .filter((e): e is MemoryEntry => e !== null)
    .sort(compareIds);
}

function packageVersion(): string {
  try {
    return (JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function makeDatapack(entries: MemoryEntry[]): Datapack {
  return {
    manifest: { name: 'rulebook-standards', version: packageVersion(), builtAt: new Date().toISOString(), count: entries.length },
    entries,
  };
}

export function writeDatapack(entries: MemoryEntry[], outFile: string): Datapack {
  const pack = makeDatapack(entries);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(pack, null, 2) + '\n');
  return pack;
}

export function readDatapack(file: string): Datapack {
  const pack = JSON.parse(readFileSync(file, 'utf8')) as Datapack;
  if (!pack || !Array.isArray(pack.entries)) throw new Error(`${file} is not a datapack (no entries array)`);
  return pack;
}

// Human-readable dump of the memory, one section per entry.
export function toMarkdown(entries: MemoryEntry[], heading = 'Rulebook shared memory'): string {
  const parts = [`# ${heading}`, '', `${entries.length} entries, exported ${new Date().toISOString()}.`, ''];
  for (const e of entries) {
    parts.push(`## ${e.id}: ${e.title}`, '');
    parts.push(`- kind: ${e.kind}`, `- tags: ${e.tags.join(', ') || '-'}`, `- source: ${e.source}`, `- author: ${e.author}`, `- created: ${e.createdAt}`, '');
    // Demote the entry's own headings so they nest under this section.
    parts.push(e.body.replace(/^(#{1,4}) /gm, '$1## '), '');
  }
  return parts.join('\n');
}
