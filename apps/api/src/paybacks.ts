import { sum } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { PaidBack, PaysBack } from '@mullu/schemas';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { AppError } from './errors.ts';

/*
 * Money that somebody pays the user for an expense (ADR-0012). It is a record of its own, in the
 * category of that expense, so it lowers what was spent there and is not income.
 */

const { account, posting, transaction } = schema;

/** The main category of each expense. What it cost besides, such as a tax, is not it. */
const categoriesOf = (tx: Tx, ids: string[]) =>
  tx
    .select({ id: transaction.id, categoryId: posting.accountId, amount: posting.amount })
    .from(transaction)
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(
      and(
        inArray(transaction.id, ids),
        eq(transaction.type, 'expense'),
        eq(posting.charge, false),
        eq(account.class, 'expense'),
      ),
    );

/** The category where money paid for this expense goes. */
export async function categoryOfExpense(tx: Tx, id: string): Promise<string> {
  const [expense] = await tx
    .select({ status: transaction.status })
    .from(transaction)
    .where(eq(transaction.id, id));
  if (expense?.status !== 'posted') throw new AppError('not-found');
  const [found] = await categoriesOf(tx, [id]);
  // Money returned by a shop is a negative expense: nobody pays for that.
  if (!found || found.amount <= 0n) throw new AppError('invalid');
  return found.categoryId;
}

/** After an expense changes category, what was paid for it goes along. */
export async function followCategory(tx: Tx, expenseId: string) {
  const own = await tx
    .select({ id: transaction.id })
    .from(transaction)
    .where(eq(transaction.paysBack, expenseId));
  const [expense] = own.length ? await categoriesOf(tx, [expenseId]) : [];
  if (!expense) return;
  const spending = tx.select({ id: account.id }).from(account).where(eq(account.class, 'expense'));
  await tx
    .update(posting)
    .set({ accountId: expense.categoryId })
    .where(
      and(
        inArray(
          posting.transactionId,
          own.map((r) => r.id),
        ),
        inArray(posting.accountId, spending),
      ),
    );
}

/** What others paid for each of these expenses. */
export async function paidBackFor(tx: Tx, ids: string[]): Promise<Map<string, PaidBack>> {
  if (!ids.length) return new Map();
  const rows = await tx
    .select({
      expense: transaction.paysBack,
      id: transaction.id,
      name: transaction.description,
      amount: posting.amount,
    })
    .from(transaction)
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(
      and(
        inArray(transaction.paysBack, ids),
        isNotNull(transaction.paysBack),
        eq(transaction.status, 'posted'),
        eq(account.class, 'expense'),
      ),
    )
    .orderBy(transaction.localDate, transaction.createdAt);
  return new Map(
    [...Map.groupBy(rows, (r) => r.expense!)].map(([id, own]) => [
      id,
      {
        total: String(-sum(own.map((r) => r.amount))),
        from: own.map((r) => ({ name: r.name, amount: String(-r.amount) })),
      },
    ]),
  );
}

/** The expenses that were paid for, to name them. */
export async function expensesNamed(tx: Tx, ids: string[]): Promise<Map<string, PaysBack>> {
  if (!ids.length) return new Map();
  const names = await tx
    .select({ id: transaction.id, name: transaction.description, date: transaction.localDate })
    .from(transaction)
    .where(inArray(transaction.id, ids));
  const categories = new Map((await categoriesOf(tx, ids)).map((r) => [r.id, r.categoryId]));
  return new Map(names.map((r) => [r.id, { ...r, categoryId: categories.get(r.id) ?? null }]));
}
