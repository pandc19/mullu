import { and, between, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from './client.ts';
import { account, posting, transaction } from './schema.ts';

/** Balance of every asset and liability account. Voided and draft transactions don't count. */
export async function accountBalances(
  tx: Tx,
): Promise<{ id: string; name: string; balance: bigint }[]> {
  const rows = await tx
    .select({
      id: account.id,
      name: account.name,
      balance: sql<string>`coalesce(sum(${posting.amount}) filter (where ${transaction.status} = 'posted'), 0)`,
    })
    .from(account)
    .leftJoin(posting, eq(posting.accountId, account.id))
    .leftJoin(transaction, eq(transaction.id, posting.transactionId))
    .where(inArray(account.class, ['asset', 'liability']))
    .groupBy(account.id)
    .orderBy(account.name);
  return rows.map((r) => ({ ...r, balance: BigInt(r.balance) }));
}

/**
 * What each investment gained or lost: every change that is not its starting balance or money
 * moved in or out.
 */
export async function investmentGains(tx: Tx): Promise<Map<string, bigint>> {
  const rows = await tx
    .select({
      id: account.id,
      gain: sql<string>`coalesce(sum(${posting.amount}) filter (where ${transaction.status} = 'posted' and ${transaction.type} not in ('opening', 'transfer')), 0)`,
    })
    .from(account)
    .leftJoin(posting, eq(posting.accountId, account.id))
    .leftJoin(transaction, eq(transaction.id, posting.transactionId))
    .where(eq(account.kind, 'investment'))
    .groupBy(account.id);
  return new Map(rows.map((r) => [r.id, BigInt(r.gain)]));
}

/** Income and spending per month, or only one such as "2026-01", as defined in docs/data-model.md. */
export async function monthlyTotals(
  tx: Tx,
  only?: string,
): Promise<{ month: string; income: bigint; spending: bigint }[]> {
  const month = sql<string>`to_char(${transaction.localDate}, 'YYYY-MM')`;
  const rows = await tx
    .select({
      month,
      income: sql<string>`coalesce(-sum(${posting.amount}) filter (where ${account.class} = 'income'), 0)`,
      spending: sql<string>`coalesce(sum(${posting.amount}) filter (where ${account.class} = 'expense'), 0)`,
    })
    .from(transaction)
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(
      and(
        eq(transaction.status, 'posted'),
        inArray(account.class, ['income', 'expense']),
        only ? eq(month, only) : undefined,
      ),
    )
    .groupBy(month)
    .orderBy(month);
  return rows.map((r) => ({
    month: r.month,
    income: BigInt(r.income),
    spending: BigInt(r.spending),
  }));
}

/** What moved in each category, by month, between two days. Spending is positive, income too. */
export async function categoryTotals(
  tx: Tx,
  from: string,
  to: string,
): Promise<{ month: string; id: string; class: 'income' | 'expense'; amount: bigint }[]> {
  const month = sql<string>`to_char(${transaction.localDate}, 'YYYY-MM')`;
  const rows = await tx
    .select({
      month,
      id: account.id,
      class: sql<'income' | 'expense'>`${account.class}`,
      amount: sql<string>`sum(${posting.amount})`,
    })
    .from(transaction)
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(
      and(
        eq(transaction.status, 'posted'),
        inArray(account.class, ['income', 'expense']),
        between(transaction.localDate, from, to),
      ),
    )
    .groupBy(month, account.id);
  return rows.map((r) => ({
    ...r,
    amount: r.class === 'income' ? -BigInt(r.amount) : BigInt(r.amount),
  }));
}

/** How much each account changed between two days. Starting and corrected balances don't count. */
export async function accountChanges(tx: Tx, from: string, to: string) {
  const rows = await tx
    .select({ id: account.id, amount: sql<string>`sum(${posting.amount})` })
    .from(posting)
    .innerJoin(transaction, eq(transaction.id, posting.transactionId))
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(
      and(
        eq(transaction.status, 'posted'),
        inArray(transaction.type, ['expense', 'income', 'transfer']),
        inArray(account.class, ['asset', 'liability']),
        between(transaction.localDate, from, to),
      ),
    )
    .groupBy(account.id);
  return new Map(rows.map((r) => [r.id, BigInt(r.amount)]));
}
