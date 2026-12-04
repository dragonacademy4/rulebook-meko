import { words } from './ast.ts';

// Names that always mean an amount of money.
const STRONG = new Set(['price', 'cost', 'amount', 'balance', 'subtotal', 'pounds', 'pound', 'gbp', 'quid', 'revenue', 'income', 'takings', 'earnings']);
// Names that can also be an entity (a refund row, a list of fees) or a count (total).
const WEAK = new Set(['fee', 'fees', 'refund', 'refunds', 'discount', 'discounts', 'charge', 'charges', 'prices', 'costs', 'amounts', 'balances', 'deposit', 'deposits', 'refundable', 'owing']);
const TOTAL = new Set(['total', 'totals']);
// amountPaid, totalRefunded, balanceDue ...
const STATE = new Set(['paid', 'refunded', 'due', 'owed', 'outstanding', 'remaining', 'discounted', 'charged', 'collected', 'taken', 'received']);
const MONEY_ANY = new Set([...STRONG, ...WEAK, ...TOTAL]);
const BOOLEAN_PREFIX = new Set(['is', 'has', 'can', 'should', 'allow', 'allows', 'needs', 'was', 'did', 'will']);

export type MoneyKind = 'ok' | 'strong' | 'weak' | 'total';

// How confident are we that a name holds money but is missing the Pence suffix?
export function moneyNameKind(name: string): MoneyKind {
  const w = words(name);
  if (w.length === 0) return 'ok';
  if (w.includes('pence') || w.includes('penny') || w.includes('pennies')) return 'ok';
  if (BOOLEAN_PREFIX.has(w[0]) && w.length > 1) return 'ok';
  const last = w[w.length - 1];
  if (STRONG.has(last)) return 'strong';
  if (STATE.has(last) && w.slice(0, -1).some((x) => MONEY_ANY.has(x))) return 'strong';
  if (TOTAL.has(last)) return w.length === 1 ? 'total' : 'weak';
  if (WEAK.has(last)) return 'weak';
  return 'ok';
}

// Does this single identifier look like it holds money (including correctly named pence)?
// Bare 'total' is excluded: it is just as often a count.
export function isMoneyish(name: string): boolean {
  const w = words(name);
  if (w.includes('pence') || w.includes('pounds')) return true;
  if (w.length > 1 && BOOLEAN_PREFIX.has(w[0])) return false;
  const k = moneyNameKind(name);
  return k === 'strong' || k === 'weak';
}

export function penceName(name: string, sql = false): string {
  if (sql || name.includes('_')) return name.replace(/_?(pounds|pound|gbp)$/i, '').replace(/_$/, '') + '_pence';
  return name.replace(/(Pounds|Pound|Gbp|GBP)$/, '') + 'Pence';
}
