import ts from 'typescript';
import { calleeObject, lineOf, propertyNameText, unwrap, walk, words } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R03: no console outside src/lib/log.ts; log fields carry IDs, counts and codes, never personal data.

const LOG_LIB = 'src/lib/log.ts';
const LOG_METHODS = new Set(['info', 'warn', 'error', 'debug', 'trace', 'fatal', 'log']);
const LOGGERS = new Set(['log', 'logger']);
const PII_WORDS = new Set(['email', 'emails', 'phone', 'phones', 'mobile', 'telephone', 'tel', 'address', 'postcode', 'dob', 'birthday', 'notes', 'note', 'surname', 'medical', 'allergy', 'allergies']);
const PII_JOINED = new Set(['firstname', 'lastname', 'fullname', 'surname', 'dateofbirth', 'birthdate', 'phonenumber', 'emailaddress']);
// Whole records that carry personal data when logged as-is.
const RECORD_NAMES = new Set(['parent', 'child', 'children', 'parents', 'body', 'input', 'payload', 'req', 'request', 'headers']);

export function isPiiName(name: string): boolean {
  const w = words(name);
  if (w.length === 0) return false;
  if (w.some((x) => PII_WORDS.has(x) || PII_JOINED.has(x))) return true;
  // name, firstName, childName, parentName ... but not 'eventName'-style technical names.
  if (w[w.length - 1] === 'name' && !['event', 'file', 'table', 'route', 'host', 'user', 'type', 'key', 'field', 'column', 'method', 'path', 'session', 'band'].includes(w[w.length - 2] ?? '')) return true;
  if (w[w.length - 1] === 'names') return true;
  return false;
}

export const noPiiLogs: Check = {
  id: 'no-pii-logs',
  rule: 'R03',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    for (const rel of srcFiles(ctx.app)) {
      if (rel === LOG_LIB) continue;
      const sf = ctx.app.sourceFile(rel);
      walk(sf, (n) => {
        if (!ts.isCallExpression(n)) return;
        const callee = unwrap(n.expression);
        if (!ts.isPropertyAccessExpression(callee)) return;
        const obj = calleeObject(n);
        if (!obj || !ts.isIdentifier(obj)) return;
        if (obj.text === 'console') {
          out.push({ file: rel, line: lineOf(n), message: `console.${callee.name.text}() in src/. Use log.info/warn/error(event, fields) from src/lib/log.ts with IDs and counts only (R03).` });
          return;
        }
        if (LOGGERS.has(obj.text) && LOG_METHODS.has(callee.name.text)) {
          const problems = piiInArgs(n.arguments);
          if (problems.length) {
            out.push({ file: rel, line: lineOf(n), message: `${obj.text}.${callee.name.text}() logs personal data (${problems.join(', ')}). Log IDs such as parentId or childId, counts and status codes only (R03).` });
          }
        }
      });
    }
    return out;
  },
};

function piiInArgs(args: readonly ts.Expression[]): string[] {
  const found: string[] = [];
  const add = (s: string): void => {
    if (!found.includes(s)) found.push(s);
  };
  args.forEach((arg, index) => {
    const a = unwrap(arg);
    // A whole record as the fields argument: log.info('x', parent)
    if (index > 0 && (ts.isIdentifier(a) || ts.isPropertyAccessExpression(a))) {
      const name = ts.isIdentifier(a) ? a.text : a.name.text;
      if (RECORD_NAMES.has(name) || isPiiName(name)) add(`\`${a.getText()}\``);
      if (ts.isPropertyAccessExpression(a) && ['body', 'value'].includes(a.name.text)) add(`\`${a.getText()}\``);
      return;
    }
    walk(a, (n) => {
      if (ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) {
        const key = propertyNameText(n.name);
        // { emailChanged: true } or { phoneUpdated: a !== b } says that something changed, not what it is.
        if (ts.isPropertyAssignment(n) && cannotHoldPii(n.initializer)) return false;
        if (key && isPiiName(key)) add(`key \`${key}\``);
      } else if (ts.isSpreadAssignment(n)) {
        const e = unwrap(n.expression);
        const name = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : '';
        if (RECORD_NAMES.has(name) || name === 'value' || name === 'row') add(`\`...${e.getText()}\``);
      } else if (ts.isPropertyAccessExpression(n)) {
        const recv = unwrap(n.expression);
        const isErrorField = ts.isIdentifier(recv) && /^(e|err|error|exception|cause)$/i.test(recv.text);
        if (isPiiName(n.name.text) && !isErrorField) add(`\`${n.getText()}\``);
        return false;
      } else if (ts.isIdentifier(n) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n) && !ts.isShorthandPropertyAssignment(n.parent)) {
        if (isPiiName(n.text)) add(`\`${n.text}\``);
      }
    });
  });
  return found;
}

function cannotHoldPii(expr: ts.Expression): boolean {
  const e = unwrap(expr);
  if (e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || ts.isNumericLiteral(e)) return true;
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) return true;
  if (ts.isBinaryExpression(e)) {
    const k = e.operatorToken.kind;
    if (k === ts.SyntaxKind.AmpersandAmpersandToken) return cannotHoldPii(e.right) && cannotHoldPii(e.left);
    if (k === ts.SyntaxKind.BarBarToken) return cannotHoldPii(e.left) && cannotHoldPii(e.right);
    return [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.LessThanToken, ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.InKeyword, ts.SyntaxKind.InstanceOfKeyword].includes(k);
  }
  if (ts.isPropertyAccessExpression(e) && e.name.text === 'length') return true;
  return false;
}
