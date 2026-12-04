import ts from 'typescript';
import { lineOf, resolveName, sqlCallArg, unwrap, walk } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R04: SQL is a prepared statement with ? placeholders; never built from ${} or + with values.

// Case-sensitive for free-standing strings, so prose like `Select a session from ...` is not mistaken for SQL.
const SQL_SHAPE_STRICT = /\b(SELECT\b[\s\S]*\bFROM|INSERT\s+(OR\s+\w+\s+)?INTO|UPDATE\b[\s\S]*\bSET|DELETE\s+FROM|CREATE\s+(TABLE|INDEX)|ALTER\s+TABLE|DROP\s+TABLE|ORDER\s+BY|VALUES\s*\()/;
const SQL_SHAPE = /\b(SELECT\b[\s\S]*\bFROM|INSERT\s+(OR\s+\w+\s+)?INTO|UPDATE\b[\s\S]*\bSET|DELETE\s+FROM|CREATE\s+(TABLE|INDEX)|ALTER\s+TABLE|DROP\s+TABLE|WHERE\b[\s\S]*[=<>]|ORDER\s+BY|VALUES\s*\()/i;
const MESSAGE = 'SQL built with %s. Use a fixed SQL string with ? placeholders and pass values to .get/.all/.run, e.g. db.prepare(\'SELECT * FROM bookings WHERE id = ?\').get(id) (R04).';

// `${ids.map(() => '?').join(', ')}` only produces placeholders, which is safe.
function isPlaceholderList(expr: ts.Expression): boolean {
  const text = expr.getText().replace(/\s+/g, '');
  return /^[\w.]+\.map\(\(\w*\)=>['"`]\?['"`]\)\.join\(['"`],?['"`]\)$/.test(text) ||
    /^(newArray|Array)\([\w.]+\)\.fill\(['"`]\?['"`]\)\.join\(['"`],?['"`]\)$/.test(text) ||
    /^Array\.from\(\{length:[\w.]+\},?\(\)=>['"`]\?['"`]\)\.join\(['"`],?['"`]\)$/.test(text) ||
    /^['"`]\?,?['"`]\.repeat\(/.test(text);
}

function literalText(expr: ts.Expression): string {
  const e = unwrap(expr);
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
  if (ts.isTemplateExpression(e)) return e.head.text + e.templateSpans.map((s) => ' ' + s.literal.text).join('');
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) return literalText(e.left) + ' ' + literalText(e.right);
  return '';
}

// Returns a description of the unsafe construction, or undefined if the expression is safe.
function unsafeConstruction(expr: ts.Expression): string | undefined {
  const e = unwrap(expr);
  if (ts.isTemplateExpression(e)) {
    const bad = e.templateSpans.filter((s) => !isPlaceholderList(s.expression));
    return bad.length ? `template substitution \`\${${bad[0].expression.getText()}}\`` : undefined;
  }
  if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.PlusToken || e.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken)) {
    const parts: ts.Expression[] = [];
    const flatten = (x: ts.Expression): void => {
      const u = unwrap(x);
      if (ts.isBinaryExpression(u) && u.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        flatten(u.left);
        flatten(u.right);
      } else parts.push(u);
    };
    flatten(e);
    const dynamic = parts.filter((p) => !(ts.isStringLiteral(p) || ts.isNoSubstitutionTemplateLiteral(p)) && !isPlaceholderList(p));
    if (dynamic.length === 0) return undefined;
    const tmpl = dynamic.find((p) => ts.isTemplateExpression(p));
    if (tmpl) return unsafeConstruction(tmpl);
    return `string concatenation of \`${dynamic[0].getText()}\``;
  }
  return undefined;
}

export const sqlParams: Check = {
  id: 'sql-params',
  rule: 'R04',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    for (const rel of srcFiles(ctx.app)) {
      const sf = ctx.app.sourceFile(rel);
      const flaggedLines = new Set<number>();
      const flaggedNodes = new Set<ts.Node>();
      const flag = (node: ts.Node, how: string): void => {
        flaggedNodes.add(node);
        const line = lineOf(node);
        if (flaggedLines.has(line)) return;
        flaggedLines.add(line);
        out.push({ file: rel, line, message: MESSAGE.replace('%s', how) });
      };
      walk(sf, (n) => {
        // 1. Any string built dynamically that reads like SQL.
        if (ts.isTemplateExpression(n) || (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && !ts.isBinaryExpression(n.parent))) {
          if (SQL_SHAPE_STRICT.test(literalText(n))) {
            const how = unsafeConstruction(n);
            if (how) flag(n, how);
          }
        }
        // 2. sql += ' AND x = ' + value
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken) {
          const target = unwrap(n.left);
          if (ts.isIdentifier(target)) {
            const d = resolveName(target);
            const initText = d?.kind === 'var' && d.init ? literalText(d.init) : '';
            if (SQL_SHAPE.test(initText) || SQL_SHAPE_STRICT.test(literalText(n.right))) {
              const how = unsafeConstruction(n.right) ?? (ts.isStringLiteral(unwrap(n.right)) || ts.isNoSubstitutionTemplateLiteral(unwrap(n.right)) ? undefined : `\`+= ${n.right.getText()}\``);
              if (how) flag(n, how);
            }
          }
        }
        // 3. db.prepare(sql) where sql is a non-literal we cannot see as a fixed string.
        if (ts.isCallExpression(n)) {
          const arg = sqlCallArg(n);
          if (!arg) return;
          const a = unwrap(arg);
          const how = unsafeConstruction(a);
          if (how) return void flag(n, how);
          if (ts.isIdentifier(a)) {
            const d = resolveName(a);
            if (d?.kind === 'var' && d.init && !flaggedNodes.has(unwrap(d.init)) && !flaggedNodes.has(d.init)) {
              const inner = unsafeConstruction(d.init);
              if (inner) flag(n, inner);
            }
          }
        }
      });
    }
    return out;
  },
};
