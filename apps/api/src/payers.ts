import { addMonths } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Payer } from '@mullu/schemas';
import type { newPayer, payerChange } from '@mullu/schemas/requests';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import { addRecord, assertSides, today } from './ledger.ts';

/*
 * People who pay their part every month (ADR-0013). Nothing is recorded by itself: a month is paid
 * once it has a record, whatever its date, and waits for one otherwise.
 */

const { payer, transaction } = schema;

const monthAfter = (month: string, count = 1) => addMonths(`${month}-01`, count).slice(0, 7);

export async function addPayer(tx: Tx, workspaceId: string, input: z.output<typeof newPayer>) {
  const { paid, since, ...row } = input;
  const now = (await today(tx)).slice(0, 7);
  if (since > monthAfter(now) || since < monthAfter(now, -12)) throw new AppError('invalid');
  // The category is one of spending: what they pay lowers it.
  await assertSides(tx, 'expense', row.accountId, row.categoryId);
  const added = await tx
    .insert(payer)
    .values({ ...row, workspaceId, since: `${since}-01` })
    .onConflictDoNothing({ target: payer.id })
    .returning({ id: payer.id });
  if (!added.length || !paid) return;
  await addRecord(tx, workspaceId, {
    type: 'income',
    id: paid.record,
    date: paid.date,
    amount: row.amount,
    name: row.name,
    accountId: row.accountId,
    categoryId: row.categoryId,
    payer: { id: row.id, month: since },
  });
}

/** What is expected from now on. What was paid stays as it is. */
export async function changePayer(tx: Tx, id: string, input: z.output<typeof payerChange>) {
  const [saved] = await tx.select().from(payer).where(eq(payer.id, id)).for('update');
  if (!saved) throw new AppError('not-found');
  const { removed, skip, ask, ...fields } = input;
  const accountId = fields.accountId ?? saved.accountId;
  const categoryId = fields.categoryId ?? saved.categoryId;
  if (fields.accountId || fields.categoryId)
    await assertSides(tx, 'expense', accountId, categoryId);
  const skipped = new Set(saved.skipped);
  if (skip) skipped.add(skip);
  if (ask) skipped.delete(ask);
  await tx
    .update(payer)
    .set({
      ...fields,
      skipped: [...skipped].sort(),
      ...(removed === undefined ? {} : { archivedAt: removed ? new Date() : null }),
    })
    .where(eq(payer.id, id));
}

export async function readPayers(tx: Tx, date: string): Promise<Payer[]> {
  const people = await tx
    .select()
    .from(payer)
    .where(isNull(payer.archivedAt))
    .orderBy(payer.createdAt, payer.id);
  if (!people.length) return [];
  const paid = await tx
    .select({ id: transaction.payerId, month: transaction.payerMonth, date: transaction.localDate })
    .from(transaction)
    .where(and(isNotNull(transaction.payerId), eq(transaction.status, 'posted')));
  const now = date.slice(0, 7);
  return people.map(({ id, name, amount, accountId, categoryId, since, skipped }) => {
    const own = paid.filter((p) => p.id === id);
    const done = new Set([...skipped, ...own.map((p) => p.month!.slice(0, 7))]);
    const waiting: string[] = [];
    for (let m = since.slice(0, 7); m <= now; m = monthAfter(m)) if (!done.has(m)) waiting.push(m);
    const next = monthAfter(now);
    return {
      id,
      name,
      amount: String(amount),
      accountId,
      categoryId,
      waiting,
      next: done.has(next) ? null : next,
      skipped,
      lastPaid:
        own
          .map((p) => p.date)
          .sort()
          .at(-1) ?? null,
    };
  });
}
