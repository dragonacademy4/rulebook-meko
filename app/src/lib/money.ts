// All money is integer pence (GBP).

// Returns `percent`% of `pence`, rounded half up to a whole penny.
// applyPercent(1250, 10) === 125, applyPercent(1050, 15) === 158 (157.5 rounds up).
export function applyPercent(pence: number, percent: number): number {
  return Math.floor((pence * percent + 50) / 100);
}

// formatPounds(1250) === '£12.50'. For text people read; JSON carries pence.
export function formatPounds(pence: number): string {
  const sign = pence < 0 ? '-' : '';
  const digits = String(Math.abs(Math.round(pence))).padStart(3, '0');
  return `${sign}£${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
