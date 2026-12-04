import ts from 'typescript';
import { calleeName, calleeObject, lineOf, unwrap, walk } from '../lib/ast.ts';
import type { AppFiles } from '../lib/context.ts';
import { srcFiles } from '../lib/context.ts';
import { isSendJson, statusOf } from '../lib/responses.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// ADR-007: new error responses are problem+json via sendProblem(); no new sendError() calls.

interface Call {
  file: string;
  line: number;
  text: string;
}

function sendErrorCalls(app: AppFiles): Call[] {
  const out: Call[] = [];
  for (const rel of srcFiles(app)) {
    walk(app.sourceFile(rel), (n) => {
      if (ts.isCallExpression(n) && calleeName(n) === 'sendError') {
        out.push({ file: rel, line: lineOf(n), text: n.arguments.map((a) => a.getText()).join(',').replace(/\s+/g, ' ') });
      }
    });
  }
  return out;
}

const PROBLEM_MSG = 'Use sendProblem(res, status, title, detail?) from src/lib/problem.ts (create it as ADR-007 shows if missing) so the response is application/problem+json (ADR-007).';

export const problemJson: Check = {
  id: 'problem-json',
  rule: 'ADR-007',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];

    // 1. More sendError() calls than the baseline: one violation per extra call.
    if (ctx.baseline) {
      const now = sendErrorCalls(ctx.app);
      const before = sendErrorCalls(ctx.baseline);
      const extra = now.length - before.length;
      if (extra > 0) {
        // Prefer calls that do not appear in the baseline (same file, same arguments).
        const pool = new Map<string, number>();
        for (const c of before) pool.set(`${c.file}|${c.text}`, (pool.get(`${c.file}|${c.text}`) ?? 0) + 1);
        const fresh: Call[] = [];
        const matched: Call[] = [];
        for (const c of now) {
          const key = `${c.file}|${c.text}`;
          const left = pool.get(key) ?? 0;
          if (left > 0) {
            pool.set(key, left - 1);
            matched.push(c);
          } else fresh.push(c);
        }
        for (const c of [...fresh, ...matched.reverse()].slice(0, extra)) {
          out.push({ file: c.file, line: c.line, message: `New sendError() call (deprecated { error } shape; ${now.length} calls vs ${before.length} in baseline). ${PROBLEM_MSG}` });
        }
      }
    }

    // 2. Hand-written error responses outside src/lib that are not problem+json.
    for (const rel of srcFiles(ctx.app)) {
      if (rel.startsWith('src/lib/')) continue;
      walk(ctx.app.sourceFile(rel), (n) => {
        if (ts.isCallExpression(n)) {
          if (isSendJson(n)) {
            const status = statusOf(n.arguments[1]);
            if (status !== undefined && status >= 400) {
              out.push({ file: rel, line: lineOf(n), message: `Error response sent with sendJson(res, ${status}, ...). ${PROBLEM_MSG}` });
            }
          } else if (calleeName(n) === 'writeHead' && calleeObject(n)) {
            const status = statusOf(n.arguments[0]);
            if (status !== undefined && status >= 400 && !/problem\+json/.test(n.arguments.slice(1).map((a) => a.getText()).join(' '))) {
              out.push({ file: rel, line: lineOf(n), message: `Error response written with writeHead(${status}) without application/problem+json. ${PROBLEM_MSG}` });
            }
          }
        } else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
          const left = unwrap(n.left);
          const status = statusOf(n.right);
          if (ts.isPropertyAccessExpression(left) && left.name.text === 'statusCode' && status !== undefined && status >= 400) {
            const fn = enclosingBlockText(n);
            if (!/problem\+json/.test(fn)) {
              out.push({ file: rel, line: lineOf(n), message: `Error response written with statusCode = ${status} without application/problem+json. ${PROBLEM_MSG}` });
            }
          }
        }
      });
    }
    return out;
  },
};

function enclosingBlockText(node: ts.Node): string {
  let p: ts.Node | undefined = node.parent;
  while (p && !ts.isBlock(p) && !ts.isSourceFile(p)) p = p.parent;
  return p ? p.getText() : '';
}
