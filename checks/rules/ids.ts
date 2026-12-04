import ts from 'typescript';
import { calleeName, calleeObject, lineOf, stringShape, unwrap, walk } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import { lineAt, stripSql } from '../lib/sql.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R10: IDs come from newId(prefix) in src/lib/ids.ts; no random/UUID/autoincrement IDs elsewhere.

const IDS_LIB = 'src/lib/ids.ts';
const RANDOM_FNS = /^(random[A-Z]\w*|getRandomValues|randomFillSync|randomFill|uuid|v4|nanoid)$/;

export const ids: Check = {
  id: 'ids',
  rule: 'R10',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    const idsText = ctx.app.exists(IDS_LIB) ? ctx.app.read(IDS_LIB) : '';
    const reportedPrefixes = new Set<string>();
    for (const rel of srcFiles(ctx.app)) {
      if (rel === IDS_LIB) continue;
      const sf = ctx.app.sourceFile(rel);
      walk(sf, (n) => {
        if (ts.isPropertyAccessExpression(n) && n.name.text === 'random' && ts.isIdentifier(unwrap(n.expression)) && (unwrap(n.expression) as ts.Identifier).text === 'Math') {
          out.push({ file: rel, line: lineOf(n), message: 'Math.random() outside src/lib/ids.ts. New record IDs come from newId(prefix) in src/lib/ids.ts (R10).' });
          return;
        }
        if (!ts.isCallExpression(n)) return;
        const name = calleeName(n);
        if (name && RANDOM_FNS.test(name)) {
          out.push({ file: rel, line: lineOf(n), message: `${name}() outside src/lib/ids.ts. New record IDs come from newId(prefix) in src/lib/ids.ts, e.g. newId('bkg') (R10).` });
        } else if (name === 'now' && ts.isIdentifier(unwrap(calleeObject(n) ?? n)) && (unwrap(calleeObject(n)!) as ts.Identifier).text === 'Date' && inPrefixedString(n)) {
          out.push({ file: rel, line: lineOf(n), message: 'ID built from Date.now(). New record IDs come from newId(prefix) in src/lib/ids.ts (R10).' });
        } else if (name === 'newId' && n.arguments[0]) {
          const arg = unwrap(n.arguments[0]);
          if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
            const prefix = arg.text;
            if (!/^[a-z]{3}$/.test(prefix)) {
              out.push({ file: rel, line: lineOf(n), message: `newId('${prefix}'): prefixes are exactly three lower-case letters, e.g. 'wtl' (R10).` });
            } else if (idsText && !new RegExp(`\\b${prefix}\\b`).test(idsText) && !reportedPrefixes.has(prefix)) {
              reportedPrefixes.add(prefix);
              out.push({ file: rel, line: lineOf(n), message: `newId('${prefix}') uses a prefix not listed in src/lib/ids.ts. Add '${prefix}' and its table to the prefix list there (R10).` });
            }
          }
        }
      });
    }
    const baselineNames = new Set((ctx.baseline?.migrations() ?? []).map((m) => m.name));
    for (const m of ctx.app.migrations()) {
      if (baselineNames.has(m.name)) continue;
      const text = stripSql(m.text);
      const re = /\bAUTOINCREMENT\b|\bINTEGER\s+PRIMARY\s+KEY\b/gi;
      let match: RegExpExecArray | null;
      const lines = new Set<number>();
      while ((match = re.exec(text))) {
        const line = lineAt(text, match.index);
        if (lines.has(line)) continue;
        lines.add(line);
        out.push({ file: m.rel, line, message: `${match[0].replace(/\s+/g, ' ').toUpperCase()} in a new migration. IDs are TEXT PRIMARY KEY filled by newId(prefix) from src/lib/ids.ts (R10).` });
      }
    }
    return out;
  },
};

// Is this node inside a template/concatenation that starts like an ID prefix ('bkg_' + ...)?
function inPrefixedString(node: ts.Node): boolean {
  let p: ts.Node = node.parent;
  while (p && !ts.isStatement(p)) {
    if (ts.isTemplateSpan(p)) p = p.parent;
    if (ts.isTemplateExpression(p) || (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.PlusToken)) {
      const shape = stringShape(p as ts.Expression, '#');
      if (shape && /^[a-z]{2,5}_/.test(shape)) return true;
    }
    p = p.parent;
  }
  return false;
}
