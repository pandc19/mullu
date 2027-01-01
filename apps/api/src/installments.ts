import type { InstallmentPart } from '@mullu/core';
import { addMonths, installmentDates, installmentParts, sum } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { InstallmentPlan, RecordPlan } from '@mullu/schemas';
import type { newInstallments, planChange } from '@mullu/schemas/requests';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import { load, moneyAccount, save, systemAccount, today } from './ledger.ts';

/*
 * Purchases in installments (ADR-0019). The purchase stays as the bank shows it. Beside it, this
 * keeps entries of its own that take it out of the spending of its month, and count a part in each
 * month as it comes. They can always be made again from the plan and its purchases.
 */

const { account, installmentPlan, installmentPurchase, occurrence, posting, transaction } = schema;
type Plan = typeof installmentPlan.$inferSelect;

interface Purchase {
  id: string;
  name: string;
  date: string;
  /** What it cost in each category, its charges included. */
  lines: { categoryId: string; amount: bigint }[];
}
interface Full {
  plan: Plan;
  purchases: Purchase[];
  categories: string[];
  months: (InstallmentPart & { date: string })[];
}

const totalOf = (p: Purchase) => sum(p.lines.map((l) => l.amount));
const principalOf = (m: InstallmentPart) => sum(m.lines);

/** Plans in use, with what each month takes. Without IDs, all of them. */
async function loadPlans(tx: Tx, ids?: string[]): Promise<Full[]> {
  const plans = await tx
    .select()
    .from(installmentPlan)
    .where(
      and(isNull(installmentPlan.archivedAt), ids ? inArray(installmentPlan.id, ids) : undefined),
    )
    .orderBy(installmentPlan.createdAt, installmentPlan.id);
  if (!plans.length) return [];
  const rows = await tx
    .select({
      plan: installmentPurchase.planId,
      id: transaction.id,
      name: transaction.description,
      date: transaction.localDate,
      categoryId: posting.accountId,
      amount: posting.amount,
      charge: posting.charge,
    })
    .from(installmentPurchase)
    .innerJoin(transaction, eq(transaction.id, installmentPurchase.transactionId))
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(
      and(
        inArray(
          installmentPurchase.planId,
          plans.map((p) => p.id),
        ),
        eq(transaction.status, 'posted'),
        eq(account.class, 'expense'),
      ),
    )
    .orderBy(transaction.localDate, transaction.createdAt, transaction.id, posting.charge);
  return plans.flatMap((plan) => {
    const own = Map.groupBy(
      rows.filter((r) => r.plan === plan.id),
      (r) => r.id,
    );
    const purchases = [...own.values()].map((lines) => ({
      id: lines[0]!.id,
      name: lines[0]!.name,
      date: lines[0]!.date,
      lines: lines.map(({ categoryId, amount }) => ({ categoryId, amount })),
    }));
    // Its only purchase is in the trash.
    if (!purchases.length) return [];
    const byCategory = new Map<string, bigint>();
    for (const { categoryId, amount } of purchases.flatMap((p) => p.lines))
      byCategory.set(categoryId, (byCategory.get(categoryId) ?? 0n) + amount);
    const parts = installmentParts([...byCategory.values()], plan.count, plan.monthly);
    if (!parts) throw new AppError('invalid');
    const dates = installmentDates(plan.firstMonth.slice(0, 7), plan.count, purchases.at(-1)!.date);
    return [
      {
        plan,
        purchases,
        categories: [...byCategory.keys()],
        months: parts.map((part, i) => ({ ...part, date: dates[i]! })),
      },
    ];
  });
}

const nameOf = ({ plan, purchases }: Full) =>
  plan.name || (purchases.length === 1 ? purchases[0]!.name : '');

/** Makes the entries of a plan again, up to today. */
async function rebuild(
  tx: Tx,
  workspaceId: string,
  id: string,
  wrong: 'invalid' | 'in-installments' = 'invalid',
) {
  await tx.select().from(installmentPlan).where(eq(installmentPlan.id, id)).for('update');
  await tx.delete(transaction).where(eq(transaction.planId, id));
  const [full] = await loadPlans(tx, [id]);
  if (!full) return;
  const { plan, purchases, categories, months } = full;
  // Nothing can count before it was bought.
  if (plan.firstMonth.slice(0, 7) < purchases.at(-1)!.date.slice(0, 7)) throw new AppError(wrong);
  const card = await moneyAccount(tx, plan.accountId);
  const later = await systemAccount(tx, workspaceId, 'installments', card.currency);
  const find = await load(tx, [card.id, later, plan.categoryId, ...categories]);
  const entry = (type: 'deferral' | 'installment', date: string, description: string) => ({
    id: crypto.randomUUID(),
    type,
    localDate: date,
    description,
    planId: id,
  });
  for (const p of purchases)
    await save(
      tx,
      workspaceId,
      entry('deferral', p.date, p.name),
      [
        ...p.lines.map((l) => ({ accountId: l.categoryId, amount: -l.amount })),
        { accountId: later, amount: totalOf(p) },
      ],
      find,
    );
  const now = await today(tx);
  for (const [seq, month] of months.entries()) {
    if (month.date > now) break;
    const lines = month.lines
      .map((amount, i) => ({ accountId: categories[i]!, amount }))
      .filter((l) => l.amount !== 0n);
    await save(
      tx,
      workspaceId,
      { ...entry('installment', month.date, nameOf(full)), planSeq: seq },
      [
        ...lines,
        { accountId: later, amount: -principalOf(month) },
        ...(month.interest
          ? [
              { accountId: plan.categoryId, amount: month.interest, charge: true },
              { accountId: card.id, amount: -month.interest },
            ]
          : []),
      ].filter((l) => l.amount !== 0n),
      find,
    );
  }
}

/** Counts the months that came since the last time. Runs when the app is opened. */
export async function recordInstallments(tx: Tx, workspaceId: string) {
  const now = await today(tx);
  const missing = async (ids?: string[]) => {
    const plans = await loadPlans(tx, ids);
    if (!plans.length) return [];
    const rows = await tx
      .select({ id: transaction.planId, count: sql<number>`count(*)::int` })
      .from(transaction)
      .where(eq(transaction.type, 'installment'))
      .groupBy(transaction.planId);
    const made = new Map(rows.map((r) => [r.id, r.count]));
    return plans.filter(
      (p) => p.months.filter((m) => m.date <= now).length > (made.get(p.plan.id) ?? 0),
    );
  };
  for (const { plan } of await missing()) {
    // Another request may be doing the same: look again once it is ours alone.
    await tx.select().from(installmentPlan).where(eq(installmentPlan.id, plan.id)).for('update');
    if ((await missing([plan.id])).length) await rebuild(tx, workspaceId, plan.id);
  }
}

/** The plan in use of a purchase. */
async function planIdOf(tx: Tx, records: string[]): Promise<string | undefined> {
  const [found] = await tx
    .select({ id: installmentPlan.id })
    .from(installmentPurchase)
    .innerJoin(installmentPlan, eq(installmentPlan.id, installmentPurchase.planId))
    .where(
      and(inArray(installmentPurchase.transactionId, records), isNull(installmentPlan.archivedAt)),
    )
    .limit(1);
  return found?.id;
}

export async function assertNotInPlan(tx: Tx, records: string[]) {
  if (await planIdOf(tx, records)) throw new AppError('in-installments');
}

/** Its amount and its account are what the bank divided, so they can't change under a plan. */
export async function purchaseChanged(tx: Tx, workspaceId: string, id: string, amounts: boolean) {
  const plan = await planIdOf(tx, [id]);
  if (!plan) return;
  if (amounts) throw new AppError('in-installments');
  await rebuild(tx, workspaceId, plan, 'in-installments');
}

/** One of several can't go to the trash: the bank still asks for the same. */
export async function purchaseDeleted(tx: Tx, workspaceId: string, id: string) {
  const plan = await planIdOf(tx, [id]);
  if (!plan) return;
  const all = await tx
    .select()
    .from(installmentPurchase)
    .where(eq(installmentPurchase.planId, plan));
  if (all.length > 1) throw new AppError('in-installments');
  await rebuild(tx, workspaceId, plan);
}

async function assertTerms(
  tx: Tx,
  terms: { categoryId?: string | undefined; first?: string | undefined },
) {
  if (
    terms.categoryId &&
    (await load(tx, [terms.categoryId]))(terms.categoryId).class !== 'expense'
  )
    throw new AppError('invalid');
  if (terms.first && terms.first > addMonths(await today(tx), 12).slice(0, 7))
    throw new AppError('invalid');
}

export async function addPlan(
  tx: Tx,
  workspaceId: string,
  input: z.output<typeof newInstallments>,
) {
  const { id, name, records, accountId, first, ...terms } = input;
  const [saved] = await tx.select().from(installmentPlan).where(eq(installmentPlan.id, id));
  if (saved) return;
  const card = await moneyAccount(tx, accountId);
  if (card.kind !== 'card') throw new AppError('invalid');
  await assertTerms(tx, { ...terms, first });
  const ids = [...new Set(records)];
  await assertNotInPlan(tx, ids);
  const bought = await tx
    .select({
      id: transaction.id,
      type: transaction.type,
      rule: occurrence.id,
      amount: posting.amount,
    })
    .from(transaction)
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .leftJoin(occurrence, eq(occurrence.transactionId, transaction.id))
    .where(
      and(
        inArray(transaction.id, ids),
        eq(transaction.status, 'posted'),
        eq(posting.accountId, accountId),
      ),
    )
    .for('update', { of: transaction });
  if (bought.length !== ids.length) throw new AppError('not-found');
  // A payment of a series changes with it, so its amount is not fixed.
  if (bought.some((b) => b.rule)) throw new AppError('is-recurring');
  if (bought.some((b) => b.type !== 'expense' || b.amount >= 0n)) throw new AppError('invalid');
  await tx
    .insert(installmentPlan)
    .values({ id, workspaceId, accountId, name, ...terms, firstMonth: `${first}-01` });
  await tx
    .insert(installmentPurchase)
    .values(ids.map((transactionId) => ({ workspaceId, planId: id, transactionId })));
  await rebuild(tx, workspaceId, id);
}

/** Other terms, or none: taken out, each purchase counts whole in its month again. */
export async function changePlan(
  tx: Tx,
  workspaceId: string,
  id: string,
  input: z.output<typeof planChange>,
) {
  const [saved] = await tx
    .select()
    .from(installmentPlan)
    .where(eq(installmentPlan.id, id))
    .for('update');
  if (!saved) throw new AppError('not-found');
  const { removed, first, ...terms } = input;
  await assertTerms(tx, input);
  if (removed === false && saved.archivedAt) {
    const own = await tx
      .select({ id: installmentPurchase.transactionId })
      .from(installmentPurchase)
      .where(eq(installmentPurchase.planId, id));
    // They may be in another plan by now.
    await assertNotInPlan(
      tx,
      own.map((p) => p.id),
    );
  }
  await tx
    .update(installmentPlan)
    .set({
      ...terms,
      ...(first ? { firstMonth: `${first}-01` } : {}),
      archivedAt: removed === undefined ? saved.archivedAt : removed ? new Date() : null,
    })
    .where(eq(installmentPlan.id, id));
  await rebuild(tx, workspaceId, id);
}

/** What a card does not ask for yet: parts of purchases up to `cut` that come in later statements. */
export type Later = { accountId: string; date: string; principal: bigint; total: bigint };

export interface PlansNow {
  plans: InstallmentPlan[];
  /** Months that did not come yet. */
  later: Later[];
  notAsked: (accountId: string, cut: string) => bigint;
}

export async function readPlans(tx: Tx, date: string): Promise<PlansNow> {
  const all = await loadPlans(tx);
  return {
    plans: all.map((full): InstallmentPlan => {
      const { plan, purchases, months } = full;
      const coming = months.filter((m) => m.date > date);
      return {
        id: plan.id,
        name: nameOf(full),
        accountId: plan.accountId,
        categoryId: plan.categoryId,
        count: plan.count,
        monthly: plan.monthly === null ? null : String(plan.monthly),
        first: plan.firstMonth.slice(0, 7),
        total: String(sum(purchases.map(totalOf))),
        interest: String(sum(months.map((m) => m.interest))),
        done: months.length - coming.length,
        left: String(sum(coming.map(principalOf))),
        next: coming.map((m) => ({
          month: m.date.slice(0, 7),
          amount: String(principalOf(m) + m.interest),
        })),
        purchases: purchases.map((p) => ({
          id: p.id,
          name: p.name,
          date: p.date,
          amount: String(totalOf(p)),
          categoryId: p.lines[0]!.categoryId,
        })),
      };
    }),
    later: all.flatMap(({ plan, months }) =>
      months
        .filter((m) => m.date > date)
        .map((m) => ({
          accountId: plan.accountId,
          date: m.date,
          principal: principalOf(m),
          total: principalOf(m) + m.interest,
        })),
    ),
    notAsked: (accountId, cut) =>
      sum(
        all
          .filter((f) => f.plan.accountId === accountId)
          .map(({ purchases, months }) => {
            const bought = sum(purchases.filter((p) => p.date <= cut).map(totalOf));
            const asked = sum(months.filter((m) => m.date <= cut).map(principalOf));
            return bought > asked ? bought - asked : 0n;
          }),
      ),
  };
}

/** For each record, the plan it is in, or the month of the plan that it is. */
export async function plansOf(tx: Tx, ids: string[]): Promise<Map<string, RecordPlan>> {
  if (!ids.length) return new Map();
  const size = sql<number>`(select count(*)::int from installment_purchase p where p.plan_id = ${installmentPlan.id})`;
  const fields = {
    record: transaction.id,
    id: installmentPlan.id,
    count: installmentPlan.count,
    accountId: installmentPlan.accountId,
    purchases: size,
  };
  const bought = await tx
    .select(fields)
    .from(installmentPurchase)
    .innerJoin(installmentPlan, eq(installmentPlan.id, installmentPurchase.planId))
    .innerJoin(transaction, eq(transaction.id, installmentPurchase.transactionId))
    .where(and(inArray(transaction.id, ids), isNull(installmentPlan.archivedAt)));
  const months = await tx
    .select({ ...fields, seq: transaction.planSeq })
    .from(transaction)
    .innerJoin(installmentPlan, eq(installmentPlan.id, transaction.planId))
    .where(inArray(transaction.id, ids));
  return new Map([
    ...bought.map(({ record, ...p }) => [record, { ...p, number: null }] as const),
    ...months.map(
      ({ record, seq, ...p }) => [record, { ...p, number: seq === null ? null : seq + 1 }] as const,
    ),
  ]);
}
