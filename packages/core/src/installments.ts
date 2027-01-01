import type { LocalDate } from './dates.ts';
import { addMonths, parts } from './dates.ts';
import type { Minor } from './money.ts';
import { sum } from './money.ts';

/*
 * Purchases that the bank divides in months (ADR-0019). Each month takes a part of every purchase
 * and, when the bank charges interest, what is left of the amount it asks for.
 */

export interface InstallmentPart {
  /** A part of each line, in the same order. */
  lines: Minor[];
  interest: Minor;
}

/** The part of month `k` when an amount is divided in `count`, so that all of them add up to it. */
const partOf = (amount: Minor, count: number, k: number): Minor =>
  (amount * BigInt(k + 1)) / BigInt(count) - (amount * BigInt(k)) / BigInt(count);

/**
 * What each month takes. `monthly` is what the bank asks for, and null without interest. Null when
 * that does not cover the purchases, or there is less than a cent for each month.
 */
export function installmentParts(
  lines: Minor[],
  count: number,
  monthly: Minor | null,
): InstallmentPart[] | null {
  const total = sum(lines);
  const n = BigInt(count);
  if (count < 2 || total < n || lines.some((l) => l <= 0n)) return null;
  const months = Array.from({ length: count }, (_, k) => lines.map((l) => partOf(l, count, k)));
  // Every month takes something.
  if (months.some((own) => sum(own) === 0n)) return null;
  const interest = monthly === null ? 0n : monthly * n - total;
  // A bank rounds too: three times 33.33 is 100.
  if (interest <= -n) return null;
  if (interest <= 0n) return months.map((own) => ({ lines: own, interest: 0n }));
  const exact = months.map((own) => monthly! - sum(own));
  // With almost no interest a month could be below zero by a cent. Then it is divided on its own.
  const each = exact.some((i) => i < 0n) ? months.map((_, k) => partOf(interest, count, k)) : exact;
  return months.map((own, k) => ({ lines: own, interest: each[k]! }));
}

/** The day each part counts: the first of its month, and never before the purchase. */
export function installmentDates(first: string, count: number, bought: LocalDate): LocalDate[] {
  return Array.from({ length: count }, (_, k) => {
    const day = addMonths(`${first}-01`, k);
    return day < bought ? bought : day;
  });
}

/** The month whose statement brings the first one. Without a cut-off day, the month after. */
export function firstInstallment(bought: LocalDate, statementDay: number | null): string {
  const month = `${bought.slice(0, 7)}-01`;
  const inThisOne =
    statementDay !== null && parts(bought).day <= parts(addMonths(month, 0, statementDay)).day;
  return addMonths(month, inThisOne ? 0 : 1).slice(0, 7);
}
