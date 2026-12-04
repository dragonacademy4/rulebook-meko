import ts from 'typescript';
import { calleeName, calleeObject, isMathCall, lineOf, propertyNameText, resolveName, sqlCallArg, sqlTextOf, unwrap, walk } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import { isMoneyish, moneyNameKind, penceName } from '../lib/money-words.ts';
import { lineAt, migrationColumns, stripSql } from '../lib/sql.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R01: money is integer pence. Names end in Pence/_pence, no float maths or own rounding.

const MONEY_LIB = 'src/lib/money.ts';
const NUMERIC_SQL = /^(INTEGER|INT|BIGINT|SMALLINT|REAL|FLOAT|DOUBLE|NUMERIC|DECIMAL|MONEY)\b/;
const FLOAT_SQL = /^(REAL|FLOAT|DOUBLE|NUMERIC|DECIMAL|MONEY)\b/;
const SQL_TYPES = new Set(['INTEGER', 'INT', 'TEXT', 'REAL', 'FLOAT', 'DOUBLE', 'NUMERIC', 'DECIMAL', 'BLOB']);
const NUMERIC_CALLS = new Set(['applyPercent', 'Number', 'parseInt', 'parseFloat', 'round', 'floor', 'ceil', 'trunc', 'abs', 'min', 'max', 'reduce', 'sum']);

export const moneyPence: Check = {
  id: 'money-pence',
  rule: 'R01',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    for (const rel of srcFiles(ctx.app)) {
      const sf = ctx.app.sourceFile(rel);
      checkNames(rel, sf, out);
      if (rel !== MONEY_LIB) checkArithmetic(rel, sf, out);
      checkSqlStrings(rel, sf, out);
    }
    for (const m of ctx.app.migrations()) checkMigration(m.rel, m.text, out);
    return out;
  },
};

function nameMessage(name: string): string {
  return `\`${name}\` looks like money but is not named in pence. Store and pass money as integer pence and name it \`${penceName(name)}\` (R01).`;
}

function hasNumberType(type: ts.TypeNode | undefined): boolean {
  if (!type) return false;
  if (type.kind === ts.SyntaxKind.NumberKeyword) return true;
  if (ts.isUnionTypeNode(type)) return type.types.some(hasNumberType);
  if (ts.isArrayTypeNode(type)) return false;
  return false;
}

function hasStringType(type: ts.TypeNode | undefined): boolean {
  if (!type) return false;
  if (type.kind === ts.SyntaxKind.StringKeyword) return true;
  if (ts.isUnionTypeNode(type)) return type.types.every((t) => hasStringType(t) || t.kind === ts.SyntaxKind.UndefinedKeyword || (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword));
  return false;
}

function isFunctionValue(e: ts.Expression | undefined): boolean {
  if (!e) return false;
  const u = unwrap(e);
  return ts.isArrowFunction(u) || ts.isFunctionExpression(u) || ts.isClassExpression(u);
}

function numericish(expr: ts.Expression | undefined): boolean {
  if (!expr) return false;
  const e = unwrap(expr);
  if (ts.isNumericLiteral(e) || ts.isBigIntLiteral(e)) return true;
  if (ts.isPrefixUnaryExpression(e)) return numericish(e.operand);
  if (ts.isStringLiteral(e)) return /^(int|number)\??$/.test(e.text);
  if (ts.isBinaryExpression(e)) {
    const k = e.operatorToken.kind;
    if (k === ts.SyntaxKind.PlusToken) return !isStringy(e.left) && !isStringy(e.right);
    return [ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken, ts.SyntaxKind.PercentToken, ts.SyntaxKind.AsteriskAsteriskToken].includes(k) ||
      ((k === ts.SyntaxKind.QuestionQuestionToken || k === ts.SyntaxKind.BarBarToken) && (numericish(e.left) || numericish(e.right)));
  }
  if (ts.isCallExpression(e)) {
    const name = calleeName(e);
    return !!name && NUMERIC_CALLS.has(name);
  }
  if (ts.isIdentifier(e)) return isMoneyish(e.text);
  if (ts.isPropertyAccessExpression(e)) return isMoneyish(e.name.text);
  if (ts.isConditionalExpression(e)) return numericish(e.whenTrue) || numericish(e.whenFalse);
  return false;
}

function isStringy(expr: ts.Expression): boolean {
  const e = unwrap(expr);
  return (ts.isStringLiteral(e) && !/^(int|number)\??$/.test(e.text)) || ts.isTemplateExpression(e) || ts.isNoSubstitutionTemplateLiteral(e);
}

// A display string such as formatPounds(pence) or a template.
function stringValue(expr: ts.Expression | undefined): boolean {
  if (!expr) return false;
  const e = unwrap(expr);
  if (isStringy(e)) return true;
  if (ts.isCallExpression(e)) {
    const name = calleeName(e) ?? '';
    return /^format/.test(name) || ['String', 'toString', 'join', 'toISOString'].includes(name);
  }
  return false;
}

// Any identifier (not a called function's name) in the expression that looks like money.
export function containsMoney(expr: ts.Node): boolean {
  let found = false;
  walk(expr, (n) => {
    if (found) return false;
    if (ts.isCallExpression(n)) {
      // Skip the callee name itself (formatPounds(...)), but look at receiver and arguments.
      const callee = unwrap(n.expression);
      if (ts.isPropertyAccessExpression(callee)) walk(callee.expression, (m) => { if (ts.isIdentifier(m) && isMoneyish(m.text)) found = true; });
      for (const a of n.arguments) if (containsMoney(a)) found = true;
      return false;
    }
    if (ts.isIdentifier(n) && isMoneyish(n.text)) found = true;
  });
  return found;
}

function checkNames(rel: string, sf: ts.SourceFile, out: Finding[]): void {
  const reported = new Set<string>();
  const flag = (name: string, node: ts.Node): void => {
    if (reported.has(name)) return;
    reported.add(name);
    out.push({ file: rel, line: lineOf(node), message: nameMessage(name) });
  };
  const consider = (name: string | undefined, node: ts.Node, value: ts.Expression | undefined, type: ts.TypeNode | undefined, opts: { allowDisplayString: boolean }): void => {
    if (!name) return;
    const kind = moneyNameKind(name);
    if (kind === 'ok') return;
    if (isFunctionValue(value)) return;
    if (opts.allowDisplayString && (stringValue(value) || hasStringType(type))) return;
    if (kind === 'strong') return flag(name, node);
    // A small bare number on a weak name is a percentage constant (const SIBLING_DISCOUNT = 10), not money.
    const smallLiteral = !!value && ts.isNumericLiteral(unwrap(value)) && Number((unwrap(value) as ts.NumericLiteral).text) <= 100;
    if (kind === 'weak' && !smallLiteral && (numericish(value) || hasNumberType(type))) return flag(name, node);
    if (kind === 'total' && value && containsMoney(value)) return flag(name, node);
  };
  walk(sf, (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) {
      consider(n.name.text, n.name, n.initializer, n.type, { allowDisplayString: true });
    } else if (ts.isParameter(n) && ts.isIdentifier(n.name)) {
      consider(n.name.text, n.name, n.initializer, n.type, { allowDisplayString: true });
    } else if (ts.isBindingElement(n) && ts.isIdentifier(n.name)) {
      consider(n.name.text, n.name, n.initializer, undefined, { allowDisplayString: true });
    } else if (ts.isPropertyAssignment(n)) {
      consider(propertyNameText(n.name), n.name, n.initializer, undefined, { allowDisplayString: false });
    } else if (ts.isShorthandPropertyAssignment(n)) {
      const d = resolveName(n.name);
      const value = d?.kind === 'var' ? d.init : undefined;
      const type = d?.kind === 'var' ? d.node.type : undefined;
      consider(n.name.text, n.name, value, type, { allowDisplayString: false });
    } else if (ts.isPropertySignature(n) || ts.isPropertyDeclaration(n)) {
      consider(propertyNameText(n.name), n.name, ts.isPropertyDeclaration(n) ? n.initializer : undefined, n.type, { allowDisplayString: true });
    }
  });
}

function checkArithmetic(rel: string, sf: ts.SourceFile, out: Finding[]): void {
  const lines = new Set<number>();
  const flag = (node: ts.Node, message: string): void => {
    const line = lineOf(node);
    if (lines.has(line)) return;
    lines.add(line);
    out.push({ file: rel, line, message });
  };
  walk(sf, (n) => {
    if (ts.isBinaryExpression(n)) {
      const k = n.operatorToken.kind;
      const isDiv = k === ts.SyntaxKind.SlashToken || k === ts.SyntaxKind.SlashEqualsToken;
      const isMul = k === ts.SyntaxKind.AsteriskToken || k === ts.SyntaxKind.AsteriskEqualsToken;
      if (isDiv || isMul) {
        const l = unwrap(n.left);
        const r = unwrap(n.right);
        const lit = ts.isNumericLiteral(r) ? r : ts.isNumericLiteral(l) && isMul ? l : undefined;
        const other = lit === r ? l : r;
        if (lit && containsMoney(other)) {
          const value = Number(lit.text);
          if (value === 100) {
            flag(n, `Money ${isDiv ? 'divided' : 'multiplied'} by 100. Keep money in integer pence; use formatPounds(pence) for display and applyPercent(pence, percent) for percentages, both from src/lib/money.ts (R01).`);
          } else if (!Number.isInteger(value)) {
            flag(n, `Money multiplied by a decimal (${lit.text}). Use applyPercent(pence, percent) from src/lib/money.ts, which rounds half up to a whole penny (R01).`);
          } else if (isDiv && value !== 1) {
            flag(n, `Money divided by ${lit.text} can leave fractional pence. Use applyPercent(pence, percent) from src/lib/money.ts (R01).`);
          }
        }
      }
    } else if (ts.isCallExpression(n)) {
      const name = calleeName(n);
      if (isMathCall(n, ['round', 'floor', 'ceil', 'trunc']) && n.arguments.some((a) => containsMoney(a))) {
        flag(n, `Own rounding of money with Math.${name}(). Use applyPercent(pence, percent) from src/lib/money.ts, which rounds half up to a whole penny (R01).`);
      } else if (name === 'toFixed') {
        const obj = calleeObject(n);
        if (obj && (containsMoney(obj) || containsDivBy100(obj))) {
          flag(n, 'toFixed() on money. Keep money as integer pence and format it with formatPounds(pence) from src/lib/money.ts (R01).');
        }
      } else if (name === 'parseFloat') {
        const target = assignedName(n);
        if (n.arguments.some((a) => containsMoney(a)) || (target && isMoneyish(target))) {
          flag(n, 'parseFloat() on money. Money is integer pence: accept an integer `...Pence` field (readBody type \'int\') instead (R01).');
        }
      }
    }
  });
}

function containsDivBy100(expr: ts.Node): boolean {
  let found = false;
  walk(expr, (n) => {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.SlashToken && ts.isNumericLiteral(unwrap(n.right)) && Number((unwrap(n.right) as ts.NumericLiteral).text) === 100) found = true;
  });
  return found;
}

function assignedName(node: ts.Node): string | undefined {
  let p: ts.Node = node.parent;
  while (p && (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isBinaryExpression(p) && p.operatorToken.kind !== ts.SyntaxKind.EqualsToken)) p = p.parent;
  if (p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
  if (p && ts.isPropertyAssignment(p)) return propertyNameText(p.name);
  if (p && ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    const l = unwrap(p.left);
    if (ts.isIdentifier(l)) return l.text;
    if (ts.isPropertyAccessExpression(l)) return l.name.text;
  }
  return undefined;
}

// Segment of a SELECT item before `AS` (back to the previous top-level comma or SELECT).
function itemBefore(text: string, asIndex: number): string {
  let depth = 0;
  let i = asIndex - 1;
  for (; i >= 0; i--) {
    const c = text[i];
    if (c === ')') depth++;
    else if (c === '(') {
      if (depth === 0) break;
      depth--;
    } else if (c === ',' && depth === 0) break;
  }
  const seg = text.slice(i + 1, asIndex);
  const sel = seg.search(/\bSELECT\b(?![\s\S]*\bSELECT\b)/i);
  return sel >= 0 ? seg.slice(sel + 6) : seg;
}

function checkSqlStrings(rel: string, sf: ts.SourceFile, out: Finding[]): void {
  walk(sf, (n) => {
    if (!ts.isCallExpression(n)) return;
    const arg = sqlCallArg(n);
    if (!arg) return;
    const raw = sqlTextOf(arg);
    if (raw === undefined) return;
    const text = stripSql(raw);
    const line = lineOf(arg);
    const re = /\bAS\s+("?)([A-Za-z_]\w*)\1/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const name = m[2];
      const seg = itemBefore(text, m.index);
      const hasPence = /pence/i.test(seg);
      if (SQL_TYPES.has(name.toUpperCase())) {
        if (hasPence && FLOAT_SQL.test(name.toUpperCase())) {
          out.push({ file: rel, line, message: `SQL casts money to ${name.toUpperCase()}. Keep money as INTEGER pence in SQL (R01).` });
        }
        continue;
      }
      const kind = moneyNameKind(name);
      if (kind === 'strong' || (hasPence && !/pence/i.test(name) && !/^(is|has)_?[a-z]/i.test(name) && !/count$/i.test(name))) {
        out.push({ file: rel, line, message: `SQL alias \`${name}\` holds money but does not end in pence. Name it \`${penceName(name, /_/.test(name) || name === name.toLowerCase())}\` (R01).` });
      }
    }
    if (/\w*pence\w*\)?\s*\/\s*100(\.0*)?\b/i.test(text)) {
      out.push({ file: rel, line, message: 'SQL divides money by 100. Keep money as integer pence; format with formatPounds(pence) in TypeScript (R01).' });
    }
  });
}

function checkMigration(rel: string, text: string, out: Finding[]): void {
  const seen = new Set<string>();
  for (const col of migrationColumns(text)) {
    const key = `${col.table}.${col.column}`;
    if (seen.has(key)) continue;
    const line = lineAt(text, col.offset);
    const kind = moneyNameKind(col.column);
    const isPence = /pence$/i.test(col.column);
    let message: string | undefined;
    if (isPence && col.type && !/^(INTEGER|INT|BIGINT)\b/.test(col.type)) {
      message = `Money column \`${col.column}\` is ${col.type}. Money columns are INTEGER pence (R01).`;
    } else if (kind === 'strong' || (kind === 'weak' && NUMERIC_SQL.test(col.type)) || (kind === 'total' && FLOAT_SQL.test(col.type))) {
      message = `Column \`${col.column}\` looks like money but does not end in _pence. Use \`${penceName(col.column, true)} INTEGER\` (R01).`;
    } else if (FLOAT_SQL.test(col.type) && isMoneyish(col.column)) {
      message = `Money column \`${col.column}\` is ${col.type}. Money columns are INTEGER pence ending _pence (R01).`;
    }
    if (message) {
      seen.add(key);
      out.push({ file: rel, line, message });
    }
  }
}
