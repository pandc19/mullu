import type { Posting } from './ledger.ts';
import { balanced, LedgerError } from './ledger.ts';
import type { Minor } from './money.ts';
import { sum } from './money.ts';

/*
 * Charges that come with an expense, such as a tax on a subscription or what the bank takes
 * (ADR-0011). They are part of the same transaction, each in its own category.
 */

/** A part of the expense, in hundredths of a percent, or an amount somebody typed. */
export type Charge =
  | { categoryId: string; rate: number }
  | {
      categoryId: string;
      /** Minor units as text, because charges are also kept and sent as JSON. */
      cents: string;
    };

/** VAT on digital services from abroad, in Ecuador: 15%. */
export const DIGITAL_TAX = 1500;

/** Half a cent or more is rounded up. */
export const chargeOf = (amount: Minor, charge: Charge): Minor =>
  'rate' in charge ? (amount * BigInt(charge.rate) + 5000n) / 10_000n : BigInt(charge.cents);

/** What leaves the account: the expense and its charges. */
export const withCharges = (amount: Minor, charges: Charge[]): Minor =>
  amount + sum(charges.map((c) => chargeOf(amount, c)));

export function sameCharges(a: Charge[] = [], b: Charge[] = []): boolean {
  const text = (list: Charge[]) =>
    list
      .map((c) => `${c.categoryId} ${'rate' in c ? `${c.rate}%` : c.cents}`)
      .sort()
      .join();
  return text(a) === text(b);
}

/** Money spent in one category, with its charges. */
export function chargedExpense(
  fromAccountId: string,
  categoryId: string,
  amount: Minor,
  charges: Charge[] = [],
): Posting[] {
  if (amount <= 0n) throw new LedgerError('An expense must be greater than zero');
  const lines = charges
    .map((c) => ({
      accountId: c.categoryId,
      amount: chargeOf(amount, c),
      charge: true,
      rate: 'rate' in c ? c.rate : null,
    }))
    // A percentage of a few cents can be nothing.
    .filter((line) => line.rate === null || line.amount !== 0n);
  if (lines.some((line) => line.amount <= 0n))
    throw new LedgerError('A charge must be greater than zero');
  return balanced([
    { accountId: categoryId, amount },
    ...lines,
    { accountId: fromAccountId, amount: -amount - sum(lines.map((line) => line.amount)) },
  ]);
}

/** The charges among the postings of a saved expense, percentages first. */
export const chargesIn = (
  postings: { accountId: string; amount: Minor; charge?: boolean; rate?: number | null }[],
): Charge[] =>
  postings
    .filter((p) => p.charge)
    .sort(
      (a, b) =>
        Number(typeof b.rate === 'number') - Number(typeof a.rate === 'number') ||
        a.accountId.localeCompare(b.accountId),
    )
    .map((p) =>
      typeof p.rate === 'number'
        ? { categoryId: p.accountId, rate: p.rate }
        : { categoryId: p.accountId, cents: String(p.amount) },
    );
