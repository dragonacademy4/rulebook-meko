import { randomBytes } from 'node:crypto';

// Every new record gets its ID from newId(prefix), e.g. newId('bkg') -> 'bkg_8f3k2m9q0a1z'.
// Prefixes are three letters and unique per table:
//   ses  sessions
//   par  parents
//   chd  children
//   bkg  bookings
//   pay  payments
// Add a new prefix here when you add a table.

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const LENGTH = 12;

export function newId(prefix: string): string {
  const bytes = randomBytes(LENGTH);
  let suffix = '';
  for (const byte of bytes) suffix += ALPHABET[byte % ALPHABET.length];
  return `${prefix}_${suffix}`;
}
