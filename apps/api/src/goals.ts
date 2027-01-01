import { fillGoals, monthlyFor } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Account, AccountKind, Goal } from '@mullu/schemas';
import { holdsGoals } from '@mullu/schemas';
import type { goalChange, newGoal } from '@mullu/schemas/requests';
import { eq, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import { moneyAccount, today } from './ledger.ts';

/* Savings goals (ADR-0015). They only look at the ledger and never change it. */

const { goal } = schema;

async function assertHolds(tx: Tx, accountId: string) {
  const row = await moneyAccount(tx, accountId);
  if (row.deletedAt || !holdsGoals(row.kind as AccountKind)) throw new AppError('invalid');
}

const firstDay = (month: string | null) => month && `${month}-01`;

export async function addGoal(tx: Tx, workspaceId: string, input: z.output<typeof newGoal>) {
  const { by, ...row } = input;
  if (by && by < (await today(tx)).slice(0, 7)) throw new AppError('invalid');
  await assertHolds(tx, row.accountId);
  await tx
    .insert(goal)
    .values({
      ...row,
      workspaceId,
      byMonth: firstDay(by),
      position: sql`(select coalesce(max(g.position), 0) + 1 from goal g)`,
    })
    .onConflictDoNothing({ target: goal.id });
}

export async function changeGoal(tx: Tx, id: string, input: z.output<typeof goalChange>) {
  const [saved] = await tx.select().from(goal).where(eq(goal.id, id)).for('update');
  if (!saved) throw new AppError('not-found');
  const { removed, first, by, ...fields } = input;
  const moves = fields.accountId !== undefined && fields.accountId !== saved.accountId;
  // Its account may have been deleted after the goal was removed.
  if (moves || removed === false) await assertHolds(tx, fields.accountId ?? saved.accountId);
  await tx
    .update(goal)
    .set({
      ...fields,
      ...(by === undefined ? {} : { byMonth: firstDay(by) }),
      ...(first ? { position: sql`(select min(g.position) - 1 from goal g)` } : {}),
      archivedAt: removed === undefined ? saved.archivedAt : removed ? new Date() : null,
    })
    .where(eq(goal.id, id));
}

/** In the order they are filled. */
export async function readGoals(tx: Tx, accounts: Account[], date: string): Promise<Goal[]> {
  const rows = await tx
    .select()
    .from(goal)
    .where(isNull(goal.archivedAt))
    .orderBy(goal.position, goal.id);
  const saved = new Map<string, bigint>();
  for (const [accountId, own] of Map.groupBy(rows, (g) => g.accountId)) {
    const balance = BigInt(accounts.find((a) => a.id === accountId)?.balance ?? 0);
    const filled = fillGoals(
      balance,
      own.map((g) => g.target),
    );
    own.forEach((g, i) => saved.set(g.id, filled[i]!));
  }
  return rows.map(({ id, name, target, accountId, byMonth }) => {
    const missing = target - saved.get(id)!;
    const monthly = byMonth && missing ? monthlyFor(missing, date, byMonth) : null;
    return {
      id,
      name,
      accountId,
      target: String(target),
      saved: String(saved.get(id)),
      missing: String(missing),
      by: byMonth?.slice(0, 7) ?? null,
      monthly: monthly === null ? null : String(monthly),
    };
  });
}
