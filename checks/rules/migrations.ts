import ts from 'typescript';
import { lineOf, stringShape, walk } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import { lineAt, migrationColumns } from '../lib/sql.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R05: schema changes only in new, correctly numbered migrations; never edit old ones; no DDL in TypeScript.

const NAME = /^(\d{4})_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/;
const DDL = /\b(CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE|ALTER\s+TABLE|DROP\s+TABLE|CREATE\s+(?:UNIQUE\s+)?INDEX|DROP\s+INDEX)\b/i;
const DB_FILE = 'src/db.ts';
const DATE_TYPES = /^(DATETIME|TIMESTAMP|DATE|TIME)\b/;

function normalise(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim();
}

export const migrations: Check = {
  id: 'migrations',
  rule: 'R05',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    const appMigrations = ctx.app.migrations();
    const byName = new Map(appMigrations.map((m) => [m.name, m]));
    const baseMigrations = ctx.baseline?.migrations() ?? [];
    const baseNames = new Set(baseMigrations.map((m) => m.name));

    // Old migrations must be untouched.
    for (const b of baseMigrations) {
      const now = byName.get(b.name);
      if (!now) {
        out.push({ file: b.rel, line: 1, message: `Existing migration ${b.name} was deleted or renamed. Never change migrations that have run; add a new numbered migration instead (R05).` });
      } else if (normalise(now.text) !== normalise(b.text)) {
        const a = normalise(now.text).split('\n');
        const o = normalise(b.text).split('\n');
        let line = 1;
        while (line <= a.length && a[line - 1] === o[line - 1]) line++;
        out.push({ file: now.rel, line, message: `Existing migration ${b.name} was edited. It has already run in production; put the change in a new migration numbered one higher than the last (R05).` });
      }
    }

    // New migrations: name format and numbering.
    const newOnes = appMigrations.filter((m) => !baseNames.has(m.name));
    let expected = 1 + Math.max(0, ...baseMigrations.map((m) => Number(NAME.exec(m.name)?.[1] ?? 0)));
    if (!ctx.baseline) expected = 1;
    const numbers = new Map<number, string>();
    for (const m of ctx.baseline ? newOnes : appMigrations) {
      const match = NAME.exec(m.name);
      if (!match) {
        out.push({ file: m.rel, line: 1, message: `Migration file name ${m.name} must be NNNN_snake_case_description.sql, e.g. 0003_add_waitlist.sql (R05).` });
        continue;
      }
      const num = Number(match[1]);
      if (numbers.has(num) || (ctx.baseline && baseMigrations.some((b) => b.name.startsWith(match[1] + '_')))) {
        out.push({ file: m.rel, line: 1, message: `Migration number ${match[1]} is already used by ${numbers.get(num) ?? 'an existing migration'}. Number new migrations one higher than the last (R05).` });
        continue;
      }
      numbers.set(num, m.name);
    }
    for (const num of [...numbers.keys()].sort((a, b) => a - b)) {
      const name = numbers.get(num)!;
      if (num !== expected) {
        out.push({ file: `migrations/${name}`, line: 1, message: `Migration ${name} should be numbered ${String(expected).padStart(4, '0')} (one higher than the last migration) (R05).` });
      }
      expected = num + 1;
    }

    // Column conventions in new migrations: timestamps are TEXT ending _at.
    for (const m of ctx.baseline ? newOnes : appMigrations) {
      for (const col of migrationColumns(m.text)) {
        const line = lineAt(m.text, col.offset);
        if (DATE_TYPES.test(col.type)) {
          out.push({ file: m.rel, line, message: `Column ${col.column} is ${col.type}. Store timestamps as TEXT ISO 8601 in a column ending _at (R05).` });
        } else if (/_at$/.test(col.column) && col.type && !/^TEXT\b/.test(col.type)) {
          out.push({ file: m.rel, line, message: `Timestamp column ${col.column} is ${col.type}. Timestamps are TEXT ISO 8601 (R05).` });
        }
      }
    }

    // No schema changes from TypeScript (src/db.ts may create its schema_migrations table).
    for (const rel of srcFiles(ctx.app)) {
      const sf = ctx.app.sourceFile(rel);
      walk(sf, (n) => {
        if (!(ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n))) return;
        const text = stringShape(n) ?? '';
        const m = DDL.exec(text);
        if (!m) return false;
        if (rel === DB_FILE && /^\s*CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+schema_migrations\b/i.test(text)) return false;
        out.push({ file: rel, line: lineOf(n), message: `${m[1].replace(/\s+/g, ' ').toUpperCase()} in TypeScript. Schema changes go in a new migrations/NNNN_description.sql file, applied by src/db.ts (R05).` });
        return false;
      });
    }
    return out;
  },
};
