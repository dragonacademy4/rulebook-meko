import ts from 'typescript';
import { lineOf, propertyNameText, walk, words } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import { responseSites } from '../lib/responses.ts';
import { lineAt, sqlIdentifiers } from '../lib/sql.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// R08: store only first name and age band for children; parent email/phone only from GET /parents/:id.

const BANNED_WORDS = new Set(['surname', 'surnames', 'lastname', 'fullname', 'dob', 'dateofbirth', 'birthdate', 'birthday', 'birthdays', 'school', 'schools', 'medical', 'medication', 'medications', 'allergy', 'allergies', 'allergic', 'photo', 'photos']);
const BANNED_PAIRS: Array<[string, string]> = [['last', 'name'], ['family', 'name'], ['full', 'name'], ['second', 'name'], ['birth', 'date'], ['date', 'birth'], ['birth', 'day']];

export function bannedChildField(name: string): boolean {
  const w = words(name);
  if (w.some((x) => BANNED_WORDS.has(x))) return true;
  for (let i = 0; i + 1 < w.length; i++) {
    for (const [a, b] of BANNED_PAIRS) if (w[i] === a && w[i + 1] === b) return true;
    if (w[i] === 'date' && w[i + 1] === 'of' && w[i + 2] === 'birth') return true;
  }
  return false;
}

function isContactKey(key: string): boolean {
  const w = words(key);
  return w.some((x) => x === 'email' || x === 'emails' || x === 'phone' || x === 'phones' || x === 'mobile' || x === 'telephone') || /^(email|phone)/i.test(key);
}

const BANNED_MSG = (name: string): string =>
  `\`${name}\` is data we must not hold about children (surname, full name, date of birth, school, photo, medical or allergy information). Store first name and age band only (R08).`;

export const childData: Check = {
  id: 'child-data',
  rule: 'R08',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    const app = ctx.app;
    for (const rel of srcFiles(app)) {
      const sf = app.sourceFile(rel);
      const reported = new Set<string>();
      const check = (name: string, node: ts.Node): void => {
        if (reported.has(name) || !bannedChildField(name)) return;
        reported.add(name);
        out.push({ file: rel, line: lineOf(node), message: BANNED_MSG(name) });
      };
      walk(sf, (n) => {
        if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) check(n.text, n);
        else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && n.parent && (ts.isPropertyAssignment(n.parent) || ts.isPropertySignature(n.parent)) && n.parent.name === n) {
          const key = propertyNameText(n);
          if (key) check(key, n);
        }
      });
    }
    for (const m of app.migrations()) {
      const reported = new Set<string>();
      for (const id of sqlIdentifiers(m.text)) {
        if (reported.has(id.name.toLowerCase()) || !bannedChildField(id.name)) continue;
        reported.add(id.name.toLowerCase());
        out.push({ file: m.rel, line: lineAt(m.text, id.offset), message: BANNED_MSG(id.name) });
      }
    }

    // Parent contact details leaving the API anywhere but GET /parents/:id.
    const schema = app.schema();
    for (const rel of app.list('src/routes', '.ts')) {
      for (const site of responseSites(app.sourceFile(rel), schema)) {
        // The parent's own record (GET, or an update to it) may show its contact details.
        const allowed = site.route ? /^\/parents\/:[^/]+$/.test(site.route.path) : rel === 'src/routes/parents.ts';
        if (allowed) continue;
        const staffContext = /coach|staff|instructor|leader/i.test(`${rel} ${site.route?.path ?? ''}`);
        const where = site.route ? `${site.route.method.toUpperCase()} ${site.route.path}` : 'this response';
        const seen = new Set<string>();
        for (const k of site.keys) {
          if (!isContactKey(k.key) || seen.has(`${k.key}:${k.line}`)) continue;
          // A coach's own contact email on a coaches endpoint is staff data, not parent data.
          if (staffContext && !/parent/i.test(k.key) && !(k.sql && /\bparents\b/i.test(k.sql))) continue;
          if (/coach|staff|club|instructor/i.test(k.key)) continue;
          seen.add(`${k.key}:${k.line}`);
          out.push({
            file: rel,
            line: k.line,
            message: `${where} returns parent contact detail \`${k.key}\`${k.source === 'row' ? ' (from a database row sent as-is)' : ''}. Only GET /parents/:id may return email or phone; return parentId instead (R08).`,
          });
        }
      }
    }
    return out;
  },
};
