// The shared-memory contract. Every backend (local SQLite, Meko) implements this.

export type MemoryKind = 'rule' | 'decision' | 'note';

export interface MemoryEntry {
  id: string;
  kind: MemoryKind;
  title: string;
  tags: string[];
  body: string;
  source: string;
  createdAt: string;
  author: string;
}

// What a caller passes to write(). Missing id means "assign the next DEC-/NOTE- id".
export type MemoryInput = Omit<MemoryEntry, 'id' | 'createdAt' | 'source' | 'author' | 'tags'> & {
  id?: string;
  tags?: string[];
  source?: string;
  createdAt?: string;
  author?: string;
};

export interface MemoryStore {
  search(query: string, limit?: number): Promise<MemoryEntry[]>;
  get(id: string): Promise<MemoryEntry | null>;
  list(): Promise<MemoryEntry[]>;
  write(entry: MemoryInput): Promise<MemoryEntry>;
  remove(id: string): Promise<boolean>;
}

export const MEMORY_KINDS: readonly MemoryKind[] = ['rule', 'decision', 'note'];

export function isMemoryKind(value: unknown): value is MemoryKind {
  return typeof value === 'string' && (MEMORY_KINDS as readonly string[]).includes(value);
}
