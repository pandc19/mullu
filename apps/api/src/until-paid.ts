import { addDays, daysBetween } from '@mullu/core';
import type { Account, Payment, UntilPaid } from '@mullu/schemas';
import { groupOf } from '@mullu/schemas';
import type { Later } from './installments.ts';

/** How far ahead `upcoming` looks. */
export const DAYS_AHEAD = 31;

const sum = (amounts: bigint[]) => amounts.reduce((total, n) => total + n, 0n);

/**
 * What is free to spend until the next income: the money of every day, less what the cards owe and
 * the payments that come first. Savings, investments and loans are not for spending, so they only
 * matter when money goes to them. Null when nothing is known to be coming.
 */
export function untilPaid(
  accounts: Account[],
  upcoming: Payment[],
  today: string,
  currency: string,
  /** Installments of the cards that did not come yet. */
  later: Later[] = [],
): UntilPaid | null {
  const own = accounts.filter((a) => !a.deleted && a.inTotal && a.currency === currency);
  const everyday = own.filter((a) => groupOf(a.kind) === 'everyday');
  const cards = own.filter((a) => groupOf(a.kind) === 'cards');
  const counted = new Set([...everyday, ...cards].map((a) => a.id));
  if (!counted.size || !upcoming.length) return null;

  const all = upcoming.map((payment) => {
    const { type, accountId, toAccountId, amount, total } = payment;
    let change = 0n;
    if (counted.has(accountId)) change += type === 'income' ? BigInt(total) : -BigInt(total);
    if (toAccountId && counted.has(toAccountId)) change += BigInt(amount);
    return { payment, change };
  });

  // A salary, not the interest of an account: at least half of the largest income. One that is
  // late is still expected, so it counts as money to come and the wait is for the one after it.
  const incomes = all.filter((p) => p.payment.type === 'income' && p.change > 0n);
  const largest = incomes.reduce((most, p) => (p.change > most ? p.change : most), 0n);
  const payday = incomes
    .filter((p) => p.payment.date > today && p.change * 2n >= largest)
    .toSorted((a, b) => a.payment.date.localeCompare(b.payment.date))[0]?.payment;

  const until = payday?.date ?? addDays(today, DAYS_AHEAD + 1);
  const before = all.filter((p) => p.payment.date < until && p.change !== 0n);
  const held = sum(everyday.map((a) => BigInt(a.balance)));
  // A card does not ask for an installment before its month.
  const coming = later.filter((m) => cards.some((a) => a.id === m.accountId));
  const due = coming.filter((m) => m.date < until);
  const notYet = sum(coming.map((m) => m.principal)) - sum(due.map((m) => m.principal));
  const interest = sum(due.map((m) => m.total - m.principal));
  const owed = sum(cards.map((a) => BigInt(a.balance))) + notYet - interest;
  const left = held + owed + sum(before.map((p) => p.change));
  return {
    payday: payday ? { name: payday.name, date: payday.date } : null,
    everyday: String(held),
    cards: cards.length ? String(owed) : null,
    later: notYet ? String(notYet) : null,
    payments: before.map(({ payment: { ruleId, seq, name, date }, change }) => ({
      ruleId,
      seq,
      name,
      date,
      change: String(change),
    })),
    left: String(left),
    perDay: left > 0n ? String(left / BigInt(daysBetween(today, until))) : null,
  };
}
