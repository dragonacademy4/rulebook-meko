import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { memoryDbPath } from './paths.ts';
import { isMemoryKind } from './store.ts';
import type { MemoryEntry, MemoryInput, MemoryStore } from './store.ts';

// Words that carry no meaning in a search ("find our rule about money").
const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'about', 'as', 'at', 'be', 'by', 'do', 'does', 'for', 'from', 'how',
  'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'our', 'should', 'that', 'the', 'this',
  'to', 'we', 'what', 'when', 'where', 'which', 'with', 'you', 'your',
]);

const ID_PREFIX: Record<string, string> = { decision: 'DEC', note: 'NOTE' };

interface Row {
  id: string;
  kind: string;
  title: string;
  tags: string;
  body: string;
  source: string;
  created_at: string;
  author: string;
}

function toEntry(row: Row): MemoryEntry {
  return {
    id: row.id,
    kind: isMemoryKind(row.kind) ? row.kind : 'note',
    title: row.title,
    tags: JSON.parse(row.tags) as string[],
    body: row.body,
    source: row.source,
    createdAt: row.created_at,
    author: row.author,
  };
}

// Turn free text into words safe for FTS5 and LIKE: no quotes, operators or column filters.
export function queryWords(query: string): string[] {
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length > 0);
  const meaningful = words.filter((w) => !STOPWORDS.has(w));
  return [...new Set(meaningful.length > 0 ? meaningful : words)];
}

export class LocalStore implements MemoryStore {
  readonly path: string;
  private db: DatabaseSync;

  constructor(path: string = memoryDbPath()) {
    this.path = path;
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        tags TEXT NOT NULL,
        body TEXT NOT NULL,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL,
        author TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5(
        id UNINDEXED, title, tags, body, tokenize = 'porter unicode61'
      );
    `);
  }

  async search(query: string, limit = 5): Promise<MemoryEntry[]> {
    const max = Math.max(1, Math.min(50, Math.floor(limit) || 5));
    const words = queryWords(query);
    if (words.length === 0) return [];

    // An exact id ("R01", "adr-007") goes first.
    const exact = words.length === 1 ? await this.get(words[0].toUpperCase()) : null;

    let rows: Row[] = [];
    try {
      const match = words.map((w) => `"${w}"`).join(' OR ');
      rows = this.db
        .prepare(
          `SELECT e.* FROM entries_fts f JOIN entries e ON e.id = f.id
           WHERE entries_fts MATCH ? ORDER BY bm25(entries_fts, 0.0, 10.0, 5.0, 1.0) LIMIT ?`,
        )
        .all(match, max) as unknown as Row[];
    } catch {
      rows = [];
    }

    if (rows.length === 0) {
      // Fallback: substring match (catches partial words FTS cannot stem).
      const clauses = words.map(() => '(lower(title) LIKE ? OR lower(tags) LIKE ? OR lower(body) LIKE ?)');
      const params = words.flatMap((w) => [`%${w}%`, `%${w}%`, `%${w}%`]);
      rows = this.db
        .prepare(`SELECT * FROM entries WHERE ${clauses.join(' OR ')} ORDER BY id LIMIT ?`)
        .all(...params, max) as unknown as Row[];
    }

    const results = rows.map(toEntry);
    if (exact) return [exact, ...results.filter((e) => e.id !== exact.id)].slice(0, max);
    return results;
  }

  async get(id: string): Promise<MemoryEntry | null> {
    const row = this.db.prepare('SELECT * FROM entries WHERE id = ? COLLATE NOCASE').get(id.trim()) as Row | undefined;
    return row ? toEntry(row) : null;
  }

  async list(): Promise<MemoryEntry[]> {
    const rows = this.db.prepare('SELECT * FROM entries').all() as unknown as Row[];
    return rows.map(toEntry).sort(compareIds);
  }

  async write(input: MemoryInput): Promise<MemoryEntry> {
    if (!isMemoryKind(input.kind)) throw new Error(`Unknown kind: ${String(input.kind)}`);
    if (!input.title?.trim()) throw new Error('title is required');
    const entry: MemoryEntry = {
      id: input.id?.trim() || this.nextId(input.kind),
      kind: input.kind,
      title: input.title.trim(),
      tags: (input.tags ?? []).map((t) => String(t).trim().toLowerCase()).filter(Boolean),
      body: input.body ?? '',
      source: input.source ?? 'memory',
      createdAt: input.createdAt ?? new Date().toISOString(),
      author: input.author ?? 'unknown',
    };
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM entries_fts WHERE id = ?').run(entry.id);
      this.db
        .prepare(
          `INSERT OR REPLACE INTO entries (id, kind, title, tags, body, source, created_at, author)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(entry.id, entry.kind, entry.title, JSON.stringify(entry.tags), entry.body, entry.source, entry.createdAt, entry.author);
      this.db
        .prepare('INSERT INTO entries_fts (id, title, tags, body) VALUES (?, ?, ?, ?)')
        .run(entry.id, entry.title, entry.tags.join(' '), entry.body);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return entry;
  }

  async remove(id: string): Promise<boolean> {
    const found = await this.get(id);
    if (!found) return false;
    this.db.prepare('DELETE FROM entries WHERE id = ?').run(found.id);
    this.db.prepare('DELETE FROM entries_fts WHERE id = ?').run(found.id);
    return true;
  }

  // Not part of MemoryStore: used by `datapack seed` / `datapack reset`.
  clear(): void {
    this.db.exec('DELETE FROM entries; DELETE FROM entries_fts;');
  }

  close(): void {
    this.db.close();
  }

  private nextId(kind: string): string {
    const prefix = ID_PREFIX[kind] ?? 'NOTE';
    const rows = this.db.prepare('SELECT id FROM entries WHERE id LIKE ?').all(`${prefix}-%`) as { id: string }[];
    let max = 0;
    for (const { id } of rows) {
      const n = Number(id.slice(prefix.length + 1));
      if (Number.isInteger(n) && n > max) max = n;
    }
    return `${prefix}-${String(max + 1).padStart(3, '0')}`;
  }
}

// R01 < R10 < ADR-001 < DEC-001 < NOTE-001, numeric within a prefix.
export function compareIds(a: { id: string }, b: { id: string }): number {
  const order = ['R', 'ADR', 'DEC', 'NOTE'];
  const split = (id: string) => {
    const m = /^([A-Za-z]+)-?(\d+)$/.exec(id);
    return m ? { p: m[1].toUpperCase(), n: Number(m[2]) } : { p: id, n: 0 };
  };
  const x = split(a.id);
  const y = split(b.id);
  const rank = (p: string) => (order.indexOf(p) === -1 ? order.length : order.indexOf(p));
  return rank(x.p) - rank(y.p) || x.p.localeCompare(y.p) || x.n - y.n;
}
