import { firstInstallment, installmentParts, parseMinor, sum } from '@mullu/core';
import type { Account, InstallmentPlan, Installments } from '@mullu/schemas';

/** How a purchase is being divided, before it is saved. */
export interface Deferral {
  count: number;
  /** What the bank asks for each month, as typed. Empty without interest. */
  monthly: string;
  /** Null while it is the month that the card says. */
  first: string | null;
  categoryId: string;
}

export const firstMonthOf = (bought: string, card: Account) =>
  firstInstallment(bought, card.card?.statementDay ?? null);

/** What to save, and what to show. Null when it does not cover the purchase. */
export function termsOf(
  { count, monthly, first, categoryId }: Deferral,
  total: bigint,
  bought: string,
  card: Account,
): { terms: Omit<Installments, 'id'>; each: bigint; interest: bigint } | null {
  const typed = monthly.trim() ? parseMinor(monthly) : null;
  if (typed === undefined || typed === 0n || count > 120) return null;
  const parts = installmentParts([total], count, typed);
  if (!parts) return null;
  return {
    terms: {
      count,
      monthly: typed === null ? null : String(typed),
      // A later purchase date can leave a chosen month behind.
      first: first && first >= bought.slice(0, 7) ? first : firstMonthOf(bought, card),
      categoryId,
    },
    each: typed ?? parts[0]!.lines[0]!,
    interest: sum(parts.map((p) => p.interest)),
  };
}

/** What the coming months of a card already have, the next one first. */
export function monthsToCome(plans: InstallmentPlan[]): { month: string; amount: bigint }[] {
  const months = new Map<string, bigint>();
  for (const { month, amount } of plans.flatMap((p) => p.next))
    months.set(month, (months.get(month) ?? 0n) + BigInt(amount));
  return [...months]
    .map(([month, amount]) => ({ month, amount }))
    .sort((a, b) => a.month.localeCompare(b.month));
}
