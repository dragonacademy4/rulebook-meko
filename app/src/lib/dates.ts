// The only file in src/ that formats dates for people. The club runs on Europe/London time.
// JSON always carries ISO 8601 strings; use these for text a parent reads.

const TIME_ZONE = 'Europe/London';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// formatUkDate('2026-12-04T16:30:00Z') === '04/12/2026'
export function formatUkDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

// formatUkTime('2026-12-04T16:30:00Z') === '16:30' (and '09:00' for 08:00Z in summer time)
export function formatUkTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}
