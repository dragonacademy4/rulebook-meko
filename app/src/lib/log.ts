// The only file in src/ allowed to use console.
// `event` is a dotted lower-case name such as 'booking.created'.
// `fields` may hold IDs, counts, amounts and status codes only: never names, emails or phone numbers.

export type LogFields = Record<string, string | number | boolean | null>;

function write(level: 'info' | 'warn' | 'error', event: string, fields: LogFields): void {
  if (process.env.NODE_ENV === 'test') return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields: LogFields = {}) => write('info', event, fields),
  warn: (event: string, fields: LogFields = {}) => write('warn', event, fields),
  error: (event: string, fields: LogFields = {}) => write('error', event, fields),
};
