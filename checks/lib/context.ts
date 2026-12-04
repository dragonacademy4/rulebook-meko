import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { parse } from './ast.ts';
import { migrationColumns } from './sql.ts';

export interface Migration {
  name: string;
  rel: string;
  text: string;
}

// Read-only view of one app directory. All paths are relative, posix style ('src/routes/x.ts').
export interface AppFiles {
  root: string;
  exists(rel: string): boolean;
  read(rel: string): string;
  list(dir: string, ext?: string): string[];
  sourceFile(rel: string): ts.SourceFile;
  migrations(): Migration[];
  // table name (lower case) -> column names, from all migrations.
  schema(): Map<string, string[]>;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'data']);

export function openApp(root: string): AppFiles {
  const textCache = new Map<string, string>();
  const sfCache = new Map<string, ts.SourceFile>();
  let schemaCache: Map<string, string[]> | null = null;

  const read = (rel: string): string => {
    let text = textCache.get(rel);
    if (text === undefined) {
      text = readFileSync(join(root, rel), 'utf8');
      textCache.set(rel, text);
    }
    return text;
  };

  const list = (dir: string, ext?: string): string[] => {
    const out: string[] = [];
    const start = join(root, dir);
    if (!existsSync(start)) return out;
    const visit = (abs: string): void => {
      for (const name of readdirSync(abs).sort()) {
        const full = join(abs, name);
        const st = statSync(full);
        if (st.isDirectory()) {
          if (!SKIP_DIRS.has(name)) visit(full);
        } else if (!ext || name.endsWith(ext)) {
          out.push(relative(root, full).split(sep).join('/'));
        }
      }
    };
    visit(start);
    return out;
  };

  const migrations = (): Migration[] =>
    list('migrations', '.sql')
      .filter((rel) => rel.split('/').length === 2)
      .map((rel) => ({ name: rel.slice('migrations/'.length), rel, text: read(rel) }));

  return {
    root,
    exists: (rel) => existsSync(join(root, rel)),
    read,
    list,
    sourceFile(rel) {
      let sf = sfCache.get(rel);
      if (!sf) {
        sf = parse(rel, read(rel));
        sfCache.set(rel, sf);
      }
      return sf;
    },
    migrations,
    schema() {
      if (!schemaCache) {
        schemaCache = new Map();
        for (const m of migrations()) {
          for (const col of migrationColumns(m.text)) {
            const cols = schemaCache.get(col.table) ?? [];
            if (!cols.includes(col.column)) cols.push(col.column);
            schemaCache.set(col.table, cols);
          }
        }
      }
      return schemaCache;
    },
  };
}

// .ts files under src/ (and optionally test/) of an app.
export function srcFiles(app: AppFiles): string[] {
  return app.list('src', '.ts');
}

export function testFiles(app: AppFiles): string[] {
  return app.list('test', '.ts');
}
