import type { Minor } from './money.ts';
import { sum } from './money.ts';

/**
 * Shares an amount between people. What somebody has typed is kept, and the rest is divided equally
 * among the others and, with `mine`, the user. Cents that don't divide go to the user, or one each
 * to the first ones. Null when it can't be done: too much was typed, or somebody would pay nothing.
 */
export function splitAmount(
  total: Minor,
  typed: (Minor | null)[],
  mine: boolean,
): { parts: Minor[]; mine: Minor } | null {
  const open = typed.filter((t) => t === null).length;
  const rest = total - sum(typed.map((t) => t ?? 0n));
  const ways = BigInt(open + (mine ? 1 : 0));
  const each = ways ? rest / ways : 0n;
  let over = mine || !open ? 0n : rest - each * ways;
  const parts = typed.map((t) => {
    if (t !== null) return t;
    const cent = over > 0n ? 1n : 0n;
    over -= cent;
    return each + cent;
  });
  const left = total - sum(parts);
  return rest < 0n || left < 0n || parts.some((p) => p <= 0n) ? null : { parts, mine: left };
}

/** What somebody pays, used for the oldest debts first. What is left over goes to the last one. */
export function payOff(amount: Minor, debts: Minor[]): Minor[] {
  let left = amount;
  const parts: Minor[] = [];
  for (const [i, debt] of debts.entries()) {
    if (left <= 0n) break;
    const part = i === debts.length - 1 || left < debt ? left : debt;
    parts.push(part);
    left -= part;
  }
  return parts;
}
