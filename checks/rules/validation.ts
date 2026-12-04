import ts from 'typescript';
import { calleeName, calleeObject, lineOf, unwrap, walk } from '../lib/ast.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R09: route files read bodies only through readBody(req, schema).

const STREAM_EVENTS = new Set(['data', 'end', 'readable']);
const REQ_NAMES = new Set(['req', 'request']);

function isReq(expr: ts.Expression | undefined): boolean {
  if (!expr) return false;
  const e = unwrap(expr);
  if (ts.isIdentifier(e)) return REQ_NAMES.has(e.text);
  if (ts.isPropertyAccessExpression(e)) return REQ_NAMES.has(e.name.text);
  return false;
}

export const validation: Check = {
  id: 'validation',
  rule: 'R09',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    for (const rel of ctx.app.list('src/routes', '.ts')) {
      const sf = ctx.app.sourceFile(rel);
      walk(sf, (n) => {
        if (ts.isCallExpression(n)) {
          const name = calleeName(n);
          const obj = calleeObject(n);
          if (name === 'parse' && obj && ts.isIdentifier(unwrap(obj)) && (unwrap(obj) as ts.Identifier).text === 'JSON') {
            out.push({ file: rel, line: lineOf(n), message: 'JSON.parse in a route. Read the body with readBody(req, schema) from src/lib/validate.ts, e.g. readBody(req, { childId: \'string\' }) (R09).' });
          } else if ((name === 'on' || name === 'once' || name === 'addListener') && isReq(obj) && n.arguments[0] && ts.isStringLiteral(n.arguments[0]) && STREAM_EVENTS.has(n.arguments[0].text)) {
            out.push({ file: rel, line: lineOf(n), message: `Reads the request stream with req.${name}('${n.arguments[0].text}'). Use readBody(req, schema) from src/lib/validate.ts (R09).` });
          } else if ((name === 'read' || name === 'pipe' || name === 'setEncoding' || name === 'text' || name === 'json' || name === 'arrayBuffer') && isReq(obj)) {
            out.push({ file: rel, line: lineOf(n), message: `Reads the request body with req.${name}(). Use readBody(req, schema) from src/lib/validate.ts (R09).` });
          } else if (name === 'json' || name === 'text' || name === 'buffer') {
            // node:stream/consumers json(req) / text(req)
            if (n.arguments.length === 1 && isReq(n.arguments[0]) && !obj) {
              out.push({ file: rel, line: lineOf(n), message: `Reads the request body with ${name}(req). Use readBody(req, schema) from src/lib/validate.ts (R09).` });
            }
          }
        } else if (ts.isForOfStatement(n) && n.awaitModifier && isReq(n.expression)) {
          out.push({ file: rel, line: lineOf(n), message: 'Reads the request stream with for await. Use readBody(req, schema) from src/lib/validate.ts (R09).' });
        }
      });
    }
    return out;
  },
};
