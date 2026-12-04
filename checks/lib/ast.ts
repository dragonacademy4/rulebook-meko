import ts from 'typescript';

export function parse(fileName: string, text: string): ts.SourceFile {
  return ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

export function lineOf(node: ts.Node): number {
  const sf = node.getSourceFile();
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

// Depth-first walk. Return false from fn to skip a node's children.
export function walk(node: ts.Node, fn: (n: ts.Node) => boolean | void): void {
  const visit = (n: ts.Node): void => {
    if (fn(n) === false) return;
    ts.forEachChild(n, visit);
  };
  visit(node);
}

// 'pricePence' -> ['price', 'pence'], 'price_pence' -> ['price', 'pence'], 'URLPath' -> ['url', 'path'].
export function words(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_\-$]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

export function unwrap(expr: ts.Expression): ts.Expression {
  let e = expr;
  for (;;) {
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e) || ts.isTypeAssertionExpression(e) || ts.isAwaitExpression(e)) {
      e = e.expression;
    } else {
      return e;
    }
  }
}

export function propertyNameText(name: ts.PropertyName | ts.BindingName | undefined): string | undefined {
  if (!name) return undefined;
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

// Name of the called function: foo() -> 'foo', a.b.foo() -> 'foo'.
export function calleeName(call: ts.CallExpression | ts.NewExpression): string | undefined {
  const callee = unwrap(call.expression);
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return undefined;
}

// Receiver of a method call as text: a.b.foo() -> 'a.b'.
export function calleeObject(call: ts.CallExpression): ts.Expression | undefined {
  const callee = unwrap(call.expression);
  if (ts.isPropertyAccessExpression(callee)) return callee.expression;
  return undefined;
}

export function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node) || ts.isGetAccessor(node) || ts.isSetAccessor(node);
}

type Decl = { kind: 'var'; init: ts.Expression | undefined; node: ts.VariableDeclaration } | { kind: 'fn'; node: ts.FunctionLikeDeclaration } | { kind: 'param' } | { kind: 'other' };

// Finds what an identifier refers to by walking up enclosing scopes in the same file.
export function resolveName(id: ts.Identifier): Decl | undefined {
  const name = id.text;
  const usePos = id.getStart();
  let node: ts.Node | undefined = id.parent;
  while (node) {
    if (isFunctionLike(node)) {
      for (const p of node.parameters) {
        if (bindsName(p.name, name)) return { kind: 'param' };
      }
    }
    if (ts.isCatchClause(node) && node.variableDeclaration && bindsName(node.variableDeclaration.name, name)) return { kind: 'other' };
    if ((ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isForStatement(node)) && node.initializer && ts.isVariableDeclarationList(node.initializer)) {
      for (const d of node.initializer.declarations) if (bindsName(d.name, name)) return { kind: 'other' };
    }
    if (ts.isBlock(node) || ts.isSourceFile(node) || ts.isModuleBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)) {
      let best: Decl | undefined;
      let bestPos = -1;
      let fallback: Decl | undefined;
      for (const st of node.statements) {
        if (ts.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) {
            if (ts.isIdentifier(d.name) && d.name.text === name) {
              const decl: Decl = { kind: 'var', init: d.initializer, node: d };
              const pos = d.getStart();
              // Prefer the latest declaration before the use; fall back to any (closures).
              if (pos <= usePos && pos > bestPos) {
                best = decl;
                bestPos = pos;
              } else if (!fallback) {
                fallback = decl;
              }
            } else if (!ts.isIdentifier(d.name) && bindsName(d.name, name)) {
              fallback = { kind: 'other' };
            }
          }
        } else if (ts.isFunctionDeclaration(st) && st.name?.text === name) {
          return { kind: 'fn', node: st };
        } else if ((ts.isImportDeclaration(st) || ts.isClassDeclaration(st)) && importsOrDeclares(st, name)) {
          return { kind: 'other' };
        }
      }
      best = best ?? fallback;
      if (best) {
        if (best.kind === 'var' && best.init) {
          const init = unwrap(best.init);
          if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return { kind: 'fn', node: init };
        }
        return best;
      }
    }
    node = node.parent;
  }
  return undefined;
}

function importsOrDeclares(st: ts.Statement, name: string): boolean {
  if (ts.isClassDeclaration(st)) return st.name?.text === name;
  if (ts.isImportDeclaration(st) && st.importClause) {
    const c = st.importClause;
    if (c.name?.text === name) return true;
    const nb = c.namedBindings;
    if (nb && ts.isNamespaceImport(nb)) return nb.name.text === name;
    if (nb && ts.isNamedImports(nb)) return nb.elements.some((e) => e.name.text === name);
  }
  return false;
}

export function bindsName(b: ts.BindingName, name: string): boolean {
  if (ts.isIdentifier(b)) return b.text === name;
  for (const el of b.elements) {
    if (ts.isOmittedExpression(el)) continue;
    if (bindsName(el.name, name)) return true;
  }
  return false;
}

// Expressions a function can return (arrow expression body or return statements, not nested functions).
export function returnExpressions(fn: ts.FunctionLikeDeclaration): ts.Expression[] {
  if (!fn.body) return [];
  if (!ts.isBlock(fn.body)) return [fn.body];
  const out: ts.Expression[] = [];
  walk(fn.body, (n) => {
    if (n !== fn.body && isFunctionLike(n)) return false;
    if (ts.isReturnStatement(n) && n.expression) out.push(n.expression);
  });
  return out;
}

// Static text of a string-ish expression; dynamic parts replaced with `dyn` marker.
export function stringShape(expr: ts.Expression, dyn = '\u0000'): string | undefined {
  const e = unwrap(expr);
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
  if (ts.isTemplateExpression(e)) {
    let s = e.head.text;
    for (const span of e.templateSpans) s += dyn + span.literal.text;
    return s;
  }
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const l = stringShape(e.left, dyn);
    const r = stringShape(e.right, dyn);
    if (l === undefined && r === undefined) return undefined;
    return (l ?? dyn) + (r ?? dyn);
  }
  return undefined;
}

// Resolve an expression to SQL text if it is a literal or a local const holding one.
export function sqlTextOf(expr: ts.Expression): string | undefined {
  const e = unwrap(expr);
  const direct = stringShape(e, '?');
  if (direct !== undefined) return direct;
  if (ts.isIdentifier(e)) {
    const d = resolveName(e);
    if (d?.kind === 'var' && d.init) return stringShape(d.init, '?');
  }
  return undefined;
}

// Is this the first argument of x.prepare(...) or x.exec(...)?
export function sqlCallArg(call: ts.CallExpression): ts.Expression | undefined {
  const name = calleeName(call);
  if ((name === 'prepare' || name === 'exec') && calleeObject(call) && call.arguments.length >= 1) return call.arguments[0];
  return undefined;
}

export function isMathCall(call: ts.CallExpression, names: string[]): boolean {
  const callee = unwrap(call.expression);
  return ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'Math' && names.includes(callee.name.text);
}
