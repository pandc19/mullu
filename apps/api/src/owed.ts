import { sum } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Debtor, Share } from '@mullu/schemas';
import type { dropShares, payShares, shares, undoPayments } from '@mullu/schemas/requests';
import { and, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import { addRecord, setDeleted } from './ledger.ts';
import { categoryOfExpense, expensesNamed, paidBackFor } from './paybacks.ts';

/*
 * What people owe the user for their part of an expense (ADR-0017). Nothing here is money yet, so
 * it is in no balance and no total. When somebody pays, that is an ordinary record (ADR-0012).
 */

const { payer, posting, account, share, transaction } = schema;
type Input = z.output<typeof shares>;

const payment = alias(transaction, 'payment');
/** Nobody paid it, or the record of its payment was deleted. */
const isWaiting = and(
  isNull(share.droppedAt),
  or(isNull(share.paidBy), ne(payment.status, 'posted')),
);

const waiting = (tx: Tx) =>
  tx
    .select({
      id: share.id,
      name: share.name,
      amount: share.amount,
      expense: share.transactionId,
      date: transaction.localDate,
    })
    .from(share)
    .innerJoin(transaction, eq(transaction.id, share.transactionId))
    .leftJoin(payment, eq(payment.id, share.paidBy))
    .orderBy(transaction.localDate, transaction.createdAt, share.name, share.id)
    .$dynamic();

/** What the expense took from its account, its charges included. */
async function costOf(tx: Tx, id: string): Promise<bigint> {
  const lines = await tx
    .select({ amount: posting.amount })
    .from(posting)
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(and(eq(posting.transactionId, id), eq(account.class, 'expense')));
  return sum(lines.map((l) => l.amount));
}

/** Who still owes a part of this expense: all of them, in place of the ones before. */
export async function setShares(tx: Tx, workspaceId: string, expense: string, input: Input) {
  await tx.select().from(transaction).where(eq(transaction.id, expense)).for('update');
  // Also makes sure that it is an expense, and not in the trash.
  await categoryOfExpense(tx, expense);
  const paid = (await paidBackFor(tx, [expense])).get(expense)?.total ?? '0';
  const asked = sum(input.map((s) => s.amount));
  if (input.length && asked + BigInt(paid) > (await costOf(tx, expense)))
    throw new AppError('invalid');
  const before = await waiting(tx).where(and(eq(share.transactionId, expense), isWaiting));
  if (before.length)
    await tx.delete(share).where(
      inArray(
        share.id,
        before.map((s) => s.id),
      ),
    );
  if (!input.length) return;
  const added = await tx
    .insert(share)
    .values(input.map((s) => ({ ...s, workspaceId, transactionId: expense })))
    .onConflictDoNothing({ target: share.id })
    .returning({ id: share.id });
  if (added.length !== input.length) throw new AppError('already-used');
}

/** Somebody paid one or more of their parts. Each one is a record that lowers its expense. */
export async function pay(tx: Tx, workspaceId: string, input: z.output<typeof payShares>) {
  for (const { record, share: id, amount } of input.payments) {
    const [own] = await tx.select().from(share).where(eq(share.id, id)).for('update');
    if (!own) throw new AppError('not-found');
    // The answer to an earlier try was lost.
    if (own.paidBy === record) continue;
    const [open] = await waiting(tx).where(and(eq(share.id, id), isWaiting));
    if (!open) throw new AppError('already-recorded');
    await addRecord(tx, workspaceId, {
      type: 'income',
      id: record,
      amount,
      date: input.date,
      name: own.name,
      accountId: input.accountId,
      categoryId: await categoryOfExpense(tx, own.transactionId),
      paysBack: own.transactionId,
    });
    const rest = own.amount - amount;
    await tx
      .update(share)
      .set({ paidBy: record, ...(rest > 0n ? { amount } : {}) })
      .where(eq(share.id, id));
    // They paid a part: the rest still waits.
    if (rest > 0n)
      await tx.insert(share).values({
        workspaceId,
        transactionId: own.transactionId,
        name: own.name,
        amount: rest,
      });
  }
}

/** Undo: the records go to the trash, and the parts wait again. */
export async function undoPay(tx: Tx, { records }: z.output<typeof undoPayments>) {
  for (const id of records) await setDeleted(tx, id, true);
}

/** They won't pay, so it is the user's. Undo asks for it again. */
export async function drop(tx: Tx, input: z.output<typeof dropShares>) {
  const changed = await tx
    .update(share)
    .set({ droppedAt: input.dropped ? new Date() : null })
    .where(inArray(share.id, input.shares))
    .returning({ id: share.id });
  if (changed.length !== new Set(input.shares).size) throw new AppError('not-found');
}

/** The parts still waiting of each of these expenses. */
export async function sharesOf(tx: Tx, ids: string[]): Promise<Map<string, Share[]>> {
  if (!ids.length) return new Map();
  const rows = await waiting(tx).where(and(inArray(share.transactionId, ids), isWaiting));
  return new Map(
    [...Map.groupBy(rows, (r) => r.expense)].map(([id, own]) => [
      id,
      own.map((s) => ({ id: s.id, name: s.name, amount: String(s.amount) })),
    ]),
  );
}

const same = (name: string) => name.trim().toLowerCase();

/** Each person who owes something, with the oldest first. */
export async function readOwed(tx: Tx): Promise<Debtor[]> {
  const rows = await waiting(tx).where(and(eq(transaction.status, 'posted'), isWaiting));
  const expenses = await expensesNamed(tx, [...new Set(rows.map((r) => r.expense))]);
  return [...Map.groupBy(rows, (r) => same(r.name)).values()].map((own) => ({
    name: own[0]!.name,
    total: String(sum(own.map((s) => s.amount))),
    shares: own.map((s) => ({
      id: s.id,
      name: s.name,
      amount: String(s.amount),
      expense: expenses.get(s.expense)!,
    })),
  }));
}

/** Names to choose from when splitting: the latest first. */
export async function readPeople(tx: Tx): Promise<string[]> {
  const shared = await tx
    .select({ name: share.name })
    .from(share)
    .orderBy(desc(share.createdAt))
    .limit(60);
  const monthly = await tx
    .select({ name: payer.name })
    .from(payer)
    .where(isNull(payer.archivedAt))
    .orderBy(payer.createdAt);
  const names = new Map<string, string>();
  for (const { name } of [...shared, ...monthly])
    if (!names.has(same(name))) names.set(same(name), name);
  return [...names.values()].slice(0, 12);
}
