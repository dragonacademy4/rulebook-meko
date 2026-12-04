import ts from 'typescript';
import { calleeName, calleeObject, lineOf, propertyNameText, resolveName, returnExpressions, sqlCallArg, sqlTextOf, unwrap, walk } from './ast.ts';
import { selectKeys } from './sql.ts';

// What JSON keys a route sends to clients through sendJson(res, status, body).

export interface ResponseKey {
  key: string;
  line: number;
  // 'literal': an object literal key we can point at. 'row': a database row sent as-is.
  source: 'literal' | 'row';
  sql?: string;
}

export interface ResponseSite {
  call: ts.CallExpression;
  line: number;
  status: number | undefined;
  route: { method: string; path: string } | undefined;
  keys: ResponseKey[];
}

const ROUTE_METHODS = new Set(['get', 'post', 'patch', 'put', 'delete']);
const PASS_THROUGH = new Set(['filter', 'slice', 'sort', 'reverse', 'concat', 'toSorted', 'toReversed', 'flat']);

export function routeOf(node: ts.Node): { method: string; path: string } | undefined {
  let n: ts.Node | undefined = node.parent;
  while (n) {
    if (ts.isCallExpression(n)) {
      const route = routeRegistration(n);
      if (route) return route;
    }
    n = n.parent;
  }
  return undefined;
}

// router.get('/path', handler) -> { method: 'get', path: '/path' }
export function routeRegistration(call: ts.CallExpression): { method: string; path: string } | undefined {
  const name = calleeName(call);
  if (!name || !ROUTE_METHODS.has(name) || !calleeObject(call)) return undefined;
  const first = call.arguments[0];
  if (!first || !(ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) || !first.text.startsWith('/')) return undefined;
  if (call.arguments.length < 2) return undefined;
  return { method: name, path: first.text };
}

export function isSendJson(call: ts.CallExpression): boolean {
  return calleeName(call) === 'sendJson' && call.arguments.length >= 3;
}

export function statusOf(expr: ts.Expression | undefined): number | undefined {
  if (!expr) return undefined;
  const e = unwrap(expr);
  return ts.isNumericLiteral(e) ? Number(e.text) : undefined;
}

export function responseSites(sf: ts.SourceFile, schema: Map<string, string[]>): ResponseSite[] {
  const sites: ResponseSite[] = [];
  walk(sf, (n) => {
    if (ts.isCallExpression(n) && isSendJson(n)) {
      const keys: ResponseKey[] = [];
      collect(n.arguments[2], keys, schema, new Set(), 0);
      sites.push({ call: n, line: lineOf(n), status: statusOf(n.arguments[1]), route: routeOf(n), keys });
    }
  });
  return sites;
}

function collect(expr: ts.Expression, keys: ResponseKey[], schema: Map<string, string[]>, seen: Set<ts.Node>, depth: number): void {
  if (depth > 8 || seen.has(expr)) return;
  seen.add(expr);
  const e = unwrap(expr);
  if (ts.isObjectLiteralExpression(e)) {
    for (const p of e.properties) {
      if (ts.isPropertyAssignment(p)) {
        const key = propertyNameText(p.name);
        if (key !== undefined) keys.push({ key, line: lineOf(p.name), source: 'literal' });
        collect(p.initializer, keys, schema, seen, depth + 1);
      } else if (ts.isShorthandPropertyAssignment(p)) {
        keys.push({ key: p.name.text, line: lineOf(p.name), source: 'literal' });
        collect(p.name, keys, schema, seen, depth + 1);
      } else if (ts.isSpreadAssignment(p)) {
        collect(p.expression, keys, schema, seen, depth + 1);
      }
    }
    return;
  }
  if (ts.isArrayLiteralExpression(e)) {
    for (const el of e.elements) collect(ts.isSpreadElement(el) ? el.expression : el, keys, schema, seen, depth + 1);
    return;
  }
  if (ts.isConditionalExpression(e)) {
    collect(e.whenTrue, keys, schema, seen, depth + 1);
    collect(e.whenFalse, keys, schema, seen, depth + 1);
    return;
  }
  if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.BarBarToken || e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)) {
    collect(e.left, keys, schema, seen, depth + 1);
    collect(e.right, keys, schema, seen, depth + 1);
    return;
  }
  if (ts.isIdentifier(e)) {
    const d = resolveName(e);
    if (d?.kind === 'var' && d.init) collect(d.init, keys, schema, seen, depth + 1);
    return;
  }
  if (ts.isCallExpression(e)) {
    const name = calleeName(e);
    const obj = calleeObject(e);
    if ((name === 'map' || name === 'flatMap') && e.arguments[0]) {
      for (const r of functionReturns(e.arguments[0])) collect(r, keys, schema, seen, depth + 1);
      return;
    }
    if (name && PASS_THROUGH.has(name) && obj) {
      collect(obj, keys, schema, seen, depth + 1);
      return;
    }
    if ((name === 'get' || name === 'all') && obj) {
      const sql = preparedSql(obj);
      if (sql !== undefined) {
        const cols = selectKeys(sql, schema);
        const line = lineOf(e);
        for (const key of cols ?? []) keys.push({ key, line, source: 'row', sql });
      }
      return;
    }
    if (ts.isIdentifier(unwrap(e.expression))) {
      for (const r of functionReturns(unwrap(e.expression))) collect(r, keys, schema, seen, depth + 1);
    }
    if (name === 'assign' && obj && ts.isIdentifier(obj) && obj.text === 'Object') {
      for (const a of e.arguments) collect(a, keys, schema, seen, depth + 1);
    }
  }
}

function functionReturns(fnExpr: ts.Expression): ts.Expression[] {
  const f = unwrap(fnExpr);
  if (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) return returnExpressions(f);
  if (ts.isIdentifier(f)) {
    const d = resolveName(f);
    if (d?.kind === 'fn') return returnExpressions(d.node);
  }
  return [];
}

// db.prepare('...') or a local `const stmt = db.prepare('...')` -> SQL text.
function preparedSql(expr: ts.Expression): string | undefined {
  const e = unwrap(expr);
  if (ts.isCallExpression(e)) {
    const arg = sqlCallArg(e);
    if (arg && calleeName(e) === 'prepare') return sqlTextOf(arg);
    return undefined;
  }
  if (ts.isIdentifier(e)) {
    const d = resolveName(e);
    if (d?.kind === 'var' && d.init) return preparedSql(d.init);
  }
  return undefined;
}
