import { addMonths, monthsBetween } from '@mullu/core';

/* Sizes of bars. These are lengths on screen, never amounts of money to show or save. */

/** How much of a bar is full, from 0 to 1. */
export function part(amount: string | bigint, whole: string | bigint): number {
  const [a, b] = [Number(amount), Number(whole)];
  return b > 0 ? Math.min(1, Math.max(0, a / b)) : 0;
}

/** The top of a scale: 1, 2, 2.5 or 5 followed by zeros. */
export function roundTop(largest: bigint): bigint {
  for (let unit = 10n; ; unit *= 10n)
    for (const step of [10n, 20n, 25n, 50n]) if (unit * step >= largest) return unit * step;
}

/**
 * A month of the year whose averages are the most useful: this year once it has six full months, and
 * until then the one before, when there are records in it.
 */
export function monthToAverage(today: string, first: string): string {
  const year = today.slice(0, 4);
  const few = monthsBetween(`${year}-01-01`, today) < 6;
  return few && first < `${year}-01`
    ? addMonths(`${year}-01-01`, -1).slice(0, 7)
    : today.slice(0, 7);
}
