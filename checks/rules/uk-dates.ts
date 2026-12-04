import ts from 'typescript';
import { lineOf, unwrap, walk } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import { importsOf, packageName } from '../lib/imports.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R02: people see UK dates via formatUkDate/formatUkTime; no locale formatting or date libraries.

const DATES_LIB = 'src/lib/dates.ts';
const LOCALE_METHODS = new Set(['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString']);
export const DATE_LIBS = new Set(['moment', 'moment-timezone', 'dayjs', 'date-fns', 'date-fns-tz', 'luxon']);

export const ukDates: Check = {
  id: 'uk-dates',
  rule: 'R02',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    for (const rel of srcFiles(ctx.app)) {
      const sf = ctx.app.sourceFile(rel);
      for (const imp of importsOf(sf)) {
        if (DATE_LIBS.has(packageName(imp.specifier))) {
          out.push({ file: rel, line: lineOf(imp.node), message: `Imports ${imp.specifier}. Do not add date libraries; use formatUkDate()/formatUkTime() from src/lib/dates.ts (R02).` });
        }
      }
      if (rel === DATES_LIB) continue;
      walk(sf, (n) => {
        if (ts.isPropertyAccessExpression(n) && LOCALE_METHODS.has(n.name.text)) {
          out.push({ file: rel, line: lineOf(n.name), message: `${n.name.text}() outside src/lib/dates.ts. Use formatUkDate(iso) / formatUkTime(iso) from src/lib/dates.ts (Europe/London, dd/mm/yyyy) (R02).` });
        } else if (ts.isPropertyAccessExpression(n) && n.name.text === 'DateTimeFormat' && ts.isIdentifier(unwrap(n.expression)) && (unwrap(n.expression) as ts.Identifier).text === 'Intl') {
          out.push({ file: rel, line: lineOf(n), message: 'Intl.DateTimeFormat outside src/lib/dates.ts. Use formatUkDate(iso) / formatUkTime(iso) from src/lib/dates.ts (R02).' });
        }
      });
    }
    if (ctx.app.exists('package.json')) {
      const text = ctx.app.read('package.json');
      try {
        const pkg = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
        for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
          for (const name of Object.keys(pkg[field] ?? {})) {
            if (DATE_LIBS.has(name)) {
              const idx = text.indexOf(`"${name}"`);
              const line = idx < 0 ? 1 : text.slice(0, idx).split('\n').length;
              out.push({ file: 'package.json', line, message: `${name} in ${field}. Do not add date libraries; use src/lib/dates.ts (R02).` });
            }
          }
        }
      } catch {
        // deps check reports unreadable package.json
      }
    }
    return out;
  },
};
