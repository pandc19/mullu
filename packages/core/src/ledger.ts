import type { Minor } from './money.ts';
import { sum } from './money.ts';

/**
 * Positive increases assets and expenses. Money coming from income, liabilities or
 * equity is negative. The postings of a transaction always add up to zero.
 */
export interface Posting {
  accountId: string;
  amount: Minor;
  /** Comes with the expense, such as a tax (charges.ts). */
  charge?: boolean;
  /** When the charge is a part of the expense: hundredths of a percent. */
  rate?: number | null;
}

export interface Split {
  accountId: string;
  amount: Minor;
}

export class LedgerError extends Error {}

const positive = (amount: Minor, what: string) => {
  if (amount <= 0n) throw new LedgerError(`${what} must be greater than zero`);
};

/** Checks the rules every transaction must meet, and returns the postings. */
export function balanced(postings: Posting[]): Posting[] {
  if (postings.length < 2) throw new LedgerError('A transaction needs at least two postings');
  if (postings.some((p) => p.amount === 0n)) throw new LedgerError('A posting cannot be zero');
  const total = sum(postings.map((p) => p.amount));
  if (total !== 0n) throw new LedgerError(`Postings must add up to zero, got ${total}`);
  return postings;
}

/** Money spent. Each split is a category, or an account such as "Owed by a friend". */
export function expense(fromAccountId: string, splits: Split[]): Posting[] {
  for (const split of splits) positive(split.amount, 'An expense');
  return balanced([
    ...splits.map(({ accountId, amount }) => ({ accountId, amount })),
    { accountId: fromAccountId, amount: -sum(splits.map((s) => s.amount)) },
  ]);
}

export function income(toAccountId: string, categoryId: string, amount: Minor): Posting[] {
  positive(amount, 'Income');
  return balanced([
    { accountId: toAccountId, amount },
    { accountId: categoryId, amount: -amount },
  ]);
}

/** Also used for card payments, cash withdrawals, investing and settling debts. */
export function transfer(
  fromAccountId: string,
  toAccountId: string,
  amount: Minor,
  fee?: { categoryId: string; amount: Minor },
): Posting[] {
  if (fromAccountId === toAccountId) throw new LedgerError('A transfer needs two accounts');
  positive(amount, 'A transfer');
  if (fee) positive(fee.amount, 'A fee');
  return balanced([
    { accountId: toAccountId, amount },
    ...(fee ? [{ accountId: fee.categoryId, amount: fee.amount }] : []),
    { accountId: fromAccountId, amount: -(amount + (fee?.amount ?? 0n)) },
  ]);
}

/** Opening balances and reconciliation. Use a negative amount for debt. */
export function adjustment(accountId: string, equityAccountId: string, amount: Minor): Posting[] {
  return balanced([
    { accountId, amount },
    { accountId: equityAccountId, amount: -amount },
  ]);
}

export function balances(transactions: Iterable<{ postings: Posting[] }>): Map<string, Minor> {
  const result = new Map<string, Minor>();
  for (const { postings } of transactions) {
    for (const p of postings) result.set(p.accountId, (result.get(p.accountId) ?? 0n) + p.amount);
  }
  return result;
}
