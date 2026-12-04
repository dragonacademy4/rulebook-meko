import ts from 'typescript';
import { calleeName, lineOf, propertyNameText, unwrap, walk } from '../lib/ast.ts';
import { responseSites, routeRegistration } from '../lib/responses.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R07: kebab-case files in src/ and test/, camelCase JSON keys, kebab-case route paths.

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SNAKE_KEY = /[A-Za-z0-9]_[A-Za-z0-9]/;

export function camel(key: string): string {
  return key.replace(/_+([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

export const naming: Check = {
  id: 'naming',
  rule: 'R07',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    const app = ctx.app;

    for (const rel of [...app.list('src'), ...app.list('test')]) {
      const base = rel.split('/').pop()!;
      const stem = base.replace(/(\.test)?\.[a-z]+$/i, '');
      if (!/\.(ts|js|mjs|cjs|json|sql)$/i.test(base)) continue;
      if (!KEBAB.test(stem)) {
        out.push({ file: rel, line: 1, message: `File name ${base} is not kebab-case. Rename it to ${toKebab(stem)}${base.slice(stem.length)} (R07).` });
      }
    }

    const schema = app.schema();
    for (const rel of app.list('src/routes', '.ts')) {
      const sf = app.sourceFile(rel);
      for (const site of responseSites(sf, schema)) {
        const rowKeys = site.keys.filter((k) => k.source === 'row' && SNAKE_KEY.test(k.key));
        for (const k of site.keys) {
          if (k.source === 'literal' && SNAKE_KEY.test(k.key)) {
            out.push({ file: rel, line: k.line, message: `JSON response key \`${k.key}\` is snake_case. Send camelCase (\`${camel(k.key)}\`) and map from the database column in the route (R07).` });
          }
        }
        // One violation per database row sent as-is (grouped by the query that produced it).
        const groups = new Map<string, typeof rowKeys>();
        for (const k of rowKeys) {
          const g = `${k.line}|${k.sql}`;
          groups.set(g, [...(groups.get(g) ?? []), k]);
        }
        for (const group of groups.values()) {
          const names = [...new Set(group.map((k) => k.key))];
          out.push({ file: rel, line: group[0].line, message: `Database row sent to the client as-is, so it has snake_case keys (${names.slice(0, 4).join(', ')}${names.length > 4 ? ', ...' : ''}). Map columns to camelCase fields (e.g. ${names[0]} -> ${camel(names[0])}) before sendJson (R07).` });
        }
      }
      walk(sf, (n) => {
        if (!ts.isCallExpression(n)) return;
        // readBody(req, { child_id: 'string' }): request fields are camelCase too.
        if (calleeName(n) === 'readBody' && n.arguments[1] && ts.isObjectLiteralExpression(unwrap(n.arguments[1]))) {
          for (const p of (unwrap(n.arguments[1]) as ts.ObjectLiteralExpression).properties) {
            const key = propertyNameText(p.name);
            if (key && SNAKE_KEY.test(key)) {
              out.push({ file: rel, line: lineOf(p), message: `Request field \`${key}\` is snake_case. JSON request fields are camelCase (\`${camel(key)}\`) (R07).` });
            }
          }
        }
        const r = routeRegistration(n);
        if (!r) return;
        const bad = r.path.split('/').filter((seg) => seg && !seg.startsWith(':') && !KEBAB.test(seg));
        if (bad.length) {
          out.push({ file: rel, line: lineOf(n), message: `Route path ${r.path} has segment(s) ${bad.join(', ')} that are not kebab-case. Use plural kebab-case nouns, e.g. /sessions/:id/waitlist-entries (R07).` });
        }
      });
    }
    return out;
  },
};

function toKebab(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[_\s]+/g, '-')
    .toLowerCase();
}
