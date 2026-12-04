import type { IncomingMessage } from 'node:http';

// readBody(req, schema) is the only way routes read a request body.
// A schema maps field names to 'string', 'int' or 'bool'; add '?' for optional, e.g.
//   const body = await readBody(req, { childId: 'string', quantity: 'int?' });
//   if (!body.ok) return sendError(res, 400, 'invalid_body', body.errors.join('; '));
//   body.value.childId // string
// Required strings must be non-empty. Fields not in the schema are dropped.

type BaseType = 'string' | 'int' | 'bool';
type FieldType = BaseType | `${BaseType}?`;
export type Schema = Record<string, FieldType>;

type TypeOf<T extends BaseType> = T extends 'string' ? string : T extends 'int' ? number : boolean;
type FieldValue<F extends FieldType> = F extends `${infer B extends BaseType}?` ? TypeOf<B> | undefined : F extends BaseType ? TypeOf<F> : never;
export type BodyOf<S extends Schema> = { [K in keyof S]: FieldValue<S[K]> };

export type ReadResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const MAX_BODY_BYTES = 100_000;

export async function readBody<const S extends Schema>(req: IncomingMessage, schema: S): Promise<ReadResult<BodyOf<S>>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return { ok: false, errors: ['body is too large'] };
    chunks.push(chunk);
  }

  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return { ok: false, errors: ['body must be valid JSON'] };
  }
  return validate(data, schema);
}

export function validate<const S extends Schema>(data: unknown, schema: S): ReadResult<BodyOf<S>> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, errors: ['body must be a JSON object'] };
  }
  const input = data as Record<string, unknown>;
  const value: Record<string, unknown> = {};
  const errors: string[] = [];

  for (const [field, fieldType] of Object.entries(schema)) {
    const optional = fieldType.endsWith('?');
    const baseType = fieldType.replace('?', '') as BaseType;
    const raw = input[field];

    if (raw === undefined || raw === null) {
      if (!optional) errors.push(`${field} is required`);
      continue;
    }
    if (baseType === 'string' && (typeof raw !== 'string' || (!optional && raw.trim() === ''))) {
      errors.push(`${field} must be a non-empty string`);
    } else if (baseType === 'int' && !Number.isInteger(raw)) {
      errors.push(`${field} must be an integer`);
    } else if (baseType === 'bool' && typeof raw !== 'boolean') {
      errors.push(`${field} must be true or false`);
    } else {
      value[field] = raw;
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: value as BodyOf<S> };
}

// '2026-12-05T09:00:00Z' style instants (UTC, with Z). Used for fields such as startsAt.
export function isIsoInstant(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(value) && !Number.isNaN(Date.parse(value));
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
