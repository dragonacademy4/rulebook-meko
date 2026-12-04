// Small, forgiving SQL helpers (SQLite dialect) for migrations and query strings.

// Blank out comments and quoted strings, keeping offsets and newlines so line numbers still work.
export function stripSql(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '-' && next === '-') {
      while (i < text.length && text[i] !== '\n') {
        out += ' ';
        i++;
      }
    } else if (c === '/' && next === '*') {
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        out += text[i] === '\n' ? '\n' : ' ';
        i++;
      }
      out += '  ';
      i += 2;
    } else if (c === "'") {
      out += "'";
      i++;
      while (i < text.length) {
        if (text[i] === "'" && text[i + 1] === "'") {
          out += '  ';
          i += 2;
        } else if (text[i] === "'") {
          break;
        } else {
          out += text[i] === '\n' ? '\n' : ' ';
          i++;
        }
      }
      if (i < text.length) {
        out += "'";
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

export function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) if (text[i] === '\n') line++;
  return line;
}

export interface ColumnDef {
  table: string;
  column: string;
  type: string;
  rest: string;
  offset: number;
}

const CONSTRAINT_START = /^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i;

function unquote(name: string): string {
  return name.replace(/^["`[]|["`\]]$/g, '');
}

// Split on commas at paren depth 0. Returns [text, startOffset] pairs.
export function splitTopLevel(text: string, base = 0): Array<[string, number]> {
  const parts: Array<[string, number]> = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      parts.push([text.slice(start, i), base + start]);
      start = i + 1;
    }
  }
  parts.push([text.slice(start), base + start]);
  return parts;
}

function findClosingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length;
}

function parseColumn(table: string, item: string, offset: number): ColumnDef | undefined {
  const lead = item.length - item.trimStart().length;
  const trimmed = item.trim();
  if (!trimmed || CONSTRAINT_START.test(trimmed)) return undefined;
  const m = /^("[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z_][\w]*)\s*([A-Za-z]+(?:\s*\([^)]*\))?)?(.*)$/s.exec(trimmed);
  if (!m) return undefined;
  return { table, column: unquote(m[1]), type: (m[2] ?? '').toUpperCase(), rest: m[3] ?? '', offset: offset + lead };
}

// Column definitions from CREATE TABLE and ALTER TABLE ... ADD COLUMN statements.
export function migrationColumns(sqlText: string): ColumnDef[] {
  const text = stripSql(sqlText);
  const out: ColumnDef[] = [];
  const create = /CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?("[^"]+"|`[^`]+`|[\w.]+)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = create.exec(text))) {
    const table = unquote(m[1]).toLowerCase();
    const open = m.index + m[0].length - 1;
    const close = findClosingParen(text, open);
    const body = text.slice(open + 1, close);
    for (const [item, off] of splitTopLevel(body, open + 1)) {
      const col = parseColumn(table, item, off);
      if (col) out.push(col);
    }
  }
  const alter = /ALTER\s+TABLE\s+("[^"]+"|`[^`]+`|[\w.]+)\s+ADD\s+(?:COLUMN\s+)?([^;]*)/gi;
  while ((m = alter.exec(text))) {
    const table = unquote(m[1]).toLowerCase();
    const col = parseColumn(table, m[2], m.index + m[0].length - m[2].length);
    if (col) out.push(col);
  }
  return out;
}

// SQL identifier-like tokens with offsets (comments and strings removed).
export function sqlIdentifiers(sqlText: string): Array<{ name: string; offset: number }> {
  const text = stripSql(sqlText);
  const out: Array<{ name: string; offset: number }> = [];
  const re = /[A-Za-z_][A-Za-z0-9_]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ name: m[0], offset: m.index });
  return out;
}

// Keys of the row objects a SELECT (or RETURNING) produces, as node:sqlite names them.
// Returns undefined when the statement is not a query we understand.
export function selectKeys(sqlText: string, schema: Map<string, string[]>): string[] | undefined {
  const text = stripSql(sqlText);
  let listText: string | undefined;
  let fromText = '';
  const sel = /\bSELECT\s+(?:DISTINCT\s+)?/i.exec(text);
  if (sel) {
    // Find FROM at depth 0 after SELECT.
    let depth = 0;
    let fromAt = -1;
    for (let i = sel.index + sel[0].length; i < text.length; i++) {
      const c = text[i];
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (depth === 0 && /\bFROM\b/iy.test(text.slice(i, i + 5)) && /\W/.test(text[i - 1] ?? ' ')) {
        fromAt = i;
        break;
      }
    }
    listText = text.slice(sel.index + sel[0].length, fromAt === -1 ? text.length : fromAt);
    fromText = fromAt === -1 ? '' : text.slice(fromAt);
  } else {
    const ret = /\bRETURNING\s+([\s\S]*)$/i.exec(text);
    const into = /\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+([\w"]+)/i.exec(text);
    if (!ret || !into) return undefined;
    listText = ret[1];
    fromText = 'FROM ' + into[1];
  }
  // alias -> table from FROM/JOIN clauses
  const aliases = new Map<string, string>();
  const tables: string[] = [];
  const fromRe = /\b(?:FROM|JOIN)\s+("?[\w]+"?)(?:\s+(?:AS\s+)?(?!ON\b|WHERE\b|JOIN\b|LEFT\b|INNER\b|CROSS\b|GROUP\b|ORDER\b|LIMIT\b|USING\b)([A-Za-z_]\w*))?/gi;
  let m: RegExpExecArray | null;
  while ((m = fromRe.exec(fromText))) {
    const table = unquote(m[1]).toLowerCase();
    tables.push(table);
    aliases.set(table, table);
    if (m[2]) aliases.set(m[2].toLowerCase(), table);
  }
  const keys: string[] = [];
  for (const [rawItem] of splitTopLevel(listText)) {
    const item = rawItem.trim().replace(/;$/, '').trim();
    if (!item) continue;
    if (item === '*') {
      for (const t of tables) keys.push(...(schema.get(t) ?? []));
      continue;
    }
    const star = /^("?\w+"?)\.\*$/.exec(item);
    if (star) {
      const t = aliases.get(unquote(star[1]).toLowerCase());
      if (t) keys.push(...(schema.get(t) ?? []));
      continue;
    }
    const alias = /\bAS\s+("[^"]+"|[A-Za-z_]\w*)\s*$/i.exec(item);
    if (alias) {
      keys.push(unquote(alias[1]));
      continue;
    }
    const col = /^(?:"?\w+"?\.)?("?[A-Za-z_]\w*"?)$/.exec(item);
    if (col) keys.push(unquote(col[1]));
    // Unaliased expressions are keyed by their text (e.g. 'COUNT(*)'); not interesting here.
  }
  return keys;
}
