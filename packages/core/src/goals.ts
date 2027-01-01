import type { LocalDate } from './dates.ts';
import { monthsBetween } from './dates.ts';
import type { Minor } from './money.ts';

/*
 * Savings goals (ADR-0015). What an account holds fills its goals one after another, so what is
 * saved for each is never typed and always matches the balance.
 */

/** What each goal has, in the order they are filled. */
export function fillGoals(balance: Minor, targets: Minor[]): Minor[] {
  let left = balance > 0n ? balance : 0n;
  return targets.map((target) => {
    const saved = left < target ? left : target;
    left -= saved;
    return saved;
  });
}

/** What to save each month, this one and the last included. Null when that month has passed. */
export function monthlyFor(missing: Minor, today: LocalDate, by: LocalDate): Minor | null {
  const months = BigInt(monthsBetween(today, by) + 1);
  if (months < 1n) return null;
  return (missing + months - 1n) / months;
}
