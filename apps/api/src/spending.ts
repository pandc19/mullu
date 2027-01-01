import { sum } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { categoryTotals, schema } from '@mullu/db';
import type { BudgetTotal, MonthTotal, Spending } from '@mullu/schemas';
import type { budgetChange } from '@mullu/schemas/requests';
import { and, desc, eq, inArray, lt, lte } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import { today } from './ledger.ts';

/*
 * Budgets, and where the money went. Every figure on those screens is worked out here. A budget
 * belongs to a main category and covers its subcategories (ADR-0010).
 */

const { account, budget } = schema;
type Row = typeof account.$inferSelect;

/** A category and its subcategories. */
export async function familyOf(tx: Tx, id: string): Promise<string[]> {
  const rows = await tx
    .select({ id: account.id, parentId: account.parentId })
    .from(account)
    .where(inArray(account.class, ['expense', 'income']));
  if (!rows.some((row) => row.id === id)) throw new AppError('not-found');
  return rows.filter((row) => row.id === id || row.parentId === id).map((row) => row.id);
}

/** The budget of each category in a month. */
async function budgetsIn(tx: Tx, month: string): Promise<Map<string, bigint>> {
  const rows = await tx
    .selectDistinctOn([budget.categoryId])
    .from(budget)
    .where(lte(budget.fromMonth, `${month}-01`))
    .orderBy(budget.categoryId, desc(budget.fromMonth));
  return new Map(rows.flatMap((r) => (r.amount === null ? [] : [[r.categoryId, r.amount]])));
}

/** Sets budgets from this month on. Past months keep the ones they had. */
export async function setBudgets(
  tx: Tx,
  workspaceId: string,
  budgets: z.output<typeof budgetChange>['budgets'],
) {
  const fromMonth = `${(await today(tx)).slice(0, 7)}-01`;
  for (const { categoryId, amount } of budgets) {
    const [category] = await tx.select().from(account).where(eq(account.id, categoryId));
    if (!category) throw new AppError('not-found');
    if (category.class !== 'expense' || category.parentId) throw new AppError('invalid');
    const [before] = await tx
      .select()
      .from(budget)
      .where(and(eq(budget.categoryId, categoryId), lt(budget.fromMonth, fromMonth)))
      .orderBy(desc(budget.fromMonth))
      .limit(1);
    if ((before?.amount ?? null) === amount) {
      // Back to what it was: nothing changes this month.
      await tx
        .delete(budget)
        .where(and(eq(budget.categoryId, categoryId), eq(budget.fromMonth, fromMonth)));
      continue;
    }
    await tx
      .insert(budget)
      .values({ workspaceId, categoryId, fromMonth, amount })
      .onConflictDoUpdate({ target: [budget.categoryId, budget.fromMonth], set: { amount } });
  }
}

const shown = (c: { id: string; spent: bigint; direct: bigint; limit: bigint | undefined }) => ({
  id: c.id,
  spent: String(c.spent),
  direct: String(c.direct),
  limit: c.limit === undefined ? null : String(c.limit),
  left: c.limit === undefined ? null : String(c.limit - c.spent),
});

const totalOf = (month: string, spending: bigint, income: bigint): MonthTotal => ({
  month,
  spending: String(spending),
  income: String(income),
  saved: String(income - spending),
});

/**
 * One month and its year. With `within`, the year counts only those categories. `first` is filled
 * in by whoever knows the records.
 */
export async function readSpending(
  tx: Tx,
  month: string,
  rows: Row[],
  within?: string[],
): Promise<Omit<Spending, 'first'>> {
  const year = month.slice(0, 4);
  const all = await categoryTotals(tx, `${year}-01-01`, `${year}-12-31`);
  const inMonth = all.filter((r) => r.month === month);
  const now = inMonth.filter((r) => r.class === 'expense');
  const totalIn = (ids: string[]) =>
    sum(inMonth.filter((r) => ids.includes(r.id)).map((r) => r.amount));
  const limits = await budgetsIn(tx, month);

  const listOf = (type: 'income' | 'expense') =>
    rows
      .filter((row) => row.class === type)
      .map((row) => {
        const subs = rows.filter((r) => r.parentId === row.id).map((r) => r.id);
        // A hidden category, or one that became a subcategory, no longer has a budget of its own.
        const limit = row.parentId || row.archivedAt ? undefined : limits.get(row.id);
        return { id: row.id, spent: totalIn([row.id, ...subs]), direct: totalIn([row.id]), limit };
      })
      .filter((c) => c.spent !== 0n || c.direct !== 0n || c.limit !== undefined)
      .sort((a, b) => (a.spent === b.spent ? 0 : a.spent < b.spent ? 1 : -1));
  const list = listOf('expense');

  const budgeted = list.filter((c) => c.limit !== undefined);
  const limit = sum(budgeted.map((c) => c.limit!));
  const spent = sum(budgeted.map((c) => c.spent));
  const total = budgeted.length
    ? ({
        limit: String(limit),
        spent: String(spent),
        left: String(limit - spent),
      } satisfies BudgetTotal)
    : null;

  const counted = within ? all.filter((r) => within.includes(r.id)) : all;
  const of = (some: typeof all, type: 'income' | 'expense') =>
    sum(some.filter((r) => r.class === type).map((r) => r.amount));
  const months = Array.from({ length: 12 }, (_, i) => {
    const name = `${year}-${String(i + 1).padStart(2, '0')}`;
    const own = counted.filter((r) => r.month === name);
    return totalOf(name, of(own, 'expense'), of(own, 'income'));
  });
  const [spending, income] = [of(counted, 'expense'), of(counted, 'income')];
  const everything = sum(now.map((r) => r.amount));
  return {
    month,
    total: months.find((m) => m.month === month)!,
    categories: list.map(shown),
    sources: listOf('income').map(shown),
    budget: total,
    unbudgeted: String(everything - spent),
    year: {
      months,
      spending: String(spending),
      income: String(income),
      saved: String(income - spending),
      rate: income > 0n ? Number(((income - spending) * 100n) / income) : null,
    },
  };
}

export async function readSpendingOf(
  tx: Tx,
  month: string,
  category: string | undefined,
  firstMonth: (within?: string[]) => Promise<string | null>,
): Promise<Spending> {
  const within = category ? await familyOf(tx, category) : undefined;
  const rows = await tx.select().from(account);
  const first = (await firstMonth(within)) ?? month;
  return { ...(await readSpending(tx, month, rows, within)), first };
}
