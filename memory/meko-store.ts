// Placeholder for the Meko-backed store (streamable HTTP MCP). Another builder replaces this file.
import type { MemoryEntry, MemoryInput, MemoryStore } from './store.ts';

const NOT_READY = 'Meko backend not configured yet';

export class MekoStore implements MemoryStore {
  async search(_query: string, _limit?: number): Promise<MemoryEntry[]> {
    throw new Error(NOT_READY);
  }
  async get(_id: string): Promise<MemoryEntry | null> {
    throw new Error(NOT_READY);
  }
  async list(): Promise<MemoryEntry[]> {
    throw new Error(NOT_READY);
  }
  async write(_entry: MemoryInput): Promise<MemoryEntry> {
    throw new Error(NOT_READY);
  }
  async remove(_id: string): Promise<boolean> {
    throw new Error(NOT_READY);
  }
}
