import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// memory/ lives directly under the repo root; resolve from this file, not the cwd,
// so the MCP server works no matter where an agent launches it.
export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const rulebookDir = join(repoRoot, '.rulebook');
export const standardsDir = join(repoRoot, 'standards');

export function memoryDbPath(): string {
  return process.env.RULEBOOK_MEMORY_DB || join(rulebookDir, 'memory.db');
}
