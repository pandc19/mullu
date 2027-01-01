import { addDays, addMonths, sum } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { accountChanges } from '@mullu/db';
import type { AccountKind, Aside, MonthPlan, Payment, Saved, Spending } from '@mullu/schemas';
import { canSetAside } from '@mullu/schemas';
import type { Row } from './ledger.ts';

/*
 * Money that is set aside each month (ADR-0018). It is not spending: it moves to savings or
 * investments, or lowers a loan. The plan is a budget of that account, and any record fills it.
 */

const most = (a: bigint, b: bigint) => (a > b ? a : b);
const lastDay = (month: string) => addDays(addMonths(`${month}-01`, 1), -1);

/** What was moved this month, against the plan. `limits` are the budgets of that month. */
export async function readAside(
  tx: Tx,
  month: string,
  rows: Row[],
  limits: Map<string, bigint>,
): Promise<{ aside: Aside | null; moved: bigint; committed: bigint }> {
  const changes = await accountChanges(tx, `${month}-01`, lastDay(month));
  const places = rows.filter((row) => canSetAside(row.kind as AccountKind));
  const all = places.map((row) => ({
    id: row.id,
    planned: row.archivedAt || row.deletedAt ? undefined : limits.get(row.id),
    moved: changes.get(row.id) ?? 0n,
  }));
  const accounts = all.flatMap(({ id, planned, moved }) =>
    planned === undefined ? [] : [{ id, planned, moved, missing: most(planned - moved, 0n) }],
  );
  return {
    aside: accounts.length
      ? {
          planned: String(sum(accounts.map((a) => a.planned))),
          moved: String(sum(accounts.map((a) => a.moved))),
          missing: String(sum(accounts.map((a) => a.missing))),
          accounts: accounts.map((a) => ({
            id: a.id,
            planned: String(a.planned),
            moved: String(a.moved),
            missing: String(a.missing),
          })),
        }
      : null,
    moved: sum(all.map((a) => a.moved)),
    committed: sum(all.map((a) => most(a.planned ?? 0n, a.moved))),
  };
}

export const savedFrom = (total: bigint, moved: bigint): Saved => ({
  total: String(total),
  moved: String(moved),
  rest: String(total - moved),
});

/** What is left of this month's income once everything that is planned is taken off. */
export function planOf(
  month: string,
  spending: Pick<Spending, 'total' | 'categories' | 'unbudgeted'>,
  committed: bigint,
  upcoming: Payment[],
): MonthPlan {
  const end = lastDay(month);
  const pending = sum(
    upcoming.filter((p) => p.type === 'income' && p.date <= end).map((p) => BigInt(p.amount)),
  );
  const income = BigInt(spending.total.income) + pending;
  const limited = spending.categories.filter((c) => c.limit !== null);
  const budgets = sum(limited.map((c) => BigInt(c.limit!)));
  const over = sum(limited.map((c) => most(-BigInt(c.left!), 0n)));
  const outside = over + most(BigInt(spending.unbudgeted), 0n);
  return {
    income: String(income),
    pending: String(pending),
    budgets: String(budgets),
    outside: String(outside),
    aside: String(committed),
    free: String(income - budgets - outside - committed),
  };
}
