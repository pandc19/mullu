import { cardDates } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Card } from '@mullu/schemas';
import type { cardTerms as newTerms } from '@mullu/schemas/requests';
import { and, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import { moneyAccount } from './ledger.ts';

/* The limit of a credit card, and what its last statement still asks for. */

const { account, cardTerms, posting, transaction } = schema;

export async function setTerms(tx: Tx, id: string, terms: z.output<typeof newTerms>) {
  const card = await moneyAccount(tx, id);
  if (card.kind !== 'card' || card.deletedAt) throw new AppError('invalid');
  const values = {
    creditLimit: terms.limit,
    statementDay: terms.statementDay,
    dueDay: terms.dueDay,
  };
  await tx
    .insert(cardTerms)
    .values({ accountId: id, workspaceId: card.workspaceId, ...values })
    .onConflictDoUpdate({ target: cardTerms.accountId, set: values });
}

/**
 * What a statement asks for is what was owed at the end of its day, less everything that came in
 * since. The starting balance has no purchases to tell apart, so all of it counts as owed by then.
 */
async function toPay(tx: Tx, id: string, cut: string, later: bigint): Promise<bigint> {
  const before = sql`(${transaction.localDate} <= ${cut} or ${transaction.type} = 'opening')`;
  const [row] = await tx
    .select({
      left: sql<string>`coalesce(-sum(${posting.amount}) filter (where ${before} or ${posting.amount} > 0), 0)`,
    })
    .from(posting)
    .innerJoin(transaction, eq(transaction.id, posting.transactionId))
    .where(and(eq(posting.accountId, id), eq(transaction.status, 'posted')));
  const left = BigInt(row!.left) - later;
  return left > 0n ? left : 0n;
}

export async function readCards(
  tx: Tx,
  today: string,
  balances: Map<string, bigint>,
  /** Purchases up to a cut-off that come in later statements. */
  notAsked: (accountId: string, cut: string) => bigint,
): Promise<Map<string, Card>> {
  const rows = await tx
    .select({
      id: cardTerms.accountId,
      limit: cardTerms.creditLimit,
      statementDay: cardTerms.statementDay,
      dueDay: cardTerms.dueDay,
    })
    .from(cardTerms)
    .innerJoin(account, eq(account.id, cardTerms.accountId))
    .where(eq(account.kind, 'card'));
  const cards = new Map<string, Card>();
  for (const { id, limit, statementDay, dueDay } of rows) {
    const dates = statementDay && dueDay ? cardDates(today, statementDay, dueDay) : null;
    cards.set(id, {
      limit: limit === null ? null : String(limit),
      available: limit === null ? null : String(limit + (balances.get(id) ?? 0n)),
      statementDay,
      dueDay,
      statement: dates && {
        ...dates,
        toPay: String(await toPay(tx, id, dates.cut, notAsked(id, dates.cut))),
      },
    });
  }
  return cards;
}
