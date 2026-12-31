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
