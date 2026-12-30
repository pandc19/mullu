import { createHash, randomUUID } from 'node:crypto';
import { dueDate } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import { and, eq } from 'drizzle-orm';
import type { Plan } from './budget-app.ts';
import { SOURCE } from './budget-app.ts';

export interface SaveResult {
  added: { accounts: number; transactions: number; rules: number; occurrences: number };
  /** Already imported, but edited in the old app since. They are not changed here. */
  changed: string[];
}

const hash = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)))
    .digest('hex');

/** Saves what is new in the plan. Items imported before are left exactly as they are. */
export async function savePlan(tx: Tx, workspaceId: string, plan: Plan): Promise<SaveResult> {
  if (plan.problems.length)
    throw new Error(`The file has ${plan.problems.length} problems; nothing was saved`);
  const s = schema;
  const known = new Map(
    (
      await tx
        .select()
        .from(s.importItem)
        .where(and(eq(s.importItem.workspaceId, workspaceId), eq(s.importItem.source, SOURCE)))
    ).map((item) => [item.externalId, item]),
  );
  const items: { externalId: string; entity: string; entityId: string; contentHash: string }[] = [];
  const changed: string[] = [];
  const added = { accounts: 0, transactions: 0, rules: 0, occurrences: 0 };

  // Accounts: parents come before children in the plan.
  const accountIds = new Map<string, string>();
  const accountRows = [];
  const cards = [];
  for (const a of plan.accounts) {
    const externalId = `account:${a.ref}`;
    const contentHash = hash(a);
    const existing = known.get(externalId);
    if (existing) {
      accountIds.set(a.ref, existing.entityId);
      if (existing.contentHash !== contentHash) changed.push(`Account or category "${a.name}"`);
      continue;
    }
    const id = randomUUID();
    accountIds.set(a.ref, id);
    accountRows.push({
      id,
      workspaceId,
      class: a.class,
      kind: a.kind,
      name: a.name,
      currency: a.currency,
      parentId: a.parentRef ? accountIds.get(a.parentRef)! : null,
      systemKey: a.systemKey ?? null,
    });
    if (a.card) cards.push({ accountId: id, workspaceId, ...a.card });
    items.push({ externalId, entity: 'account', entityId: id, contentHash });
  }
  await insertAll(accountRows, (rows) => tx.insert(s.account).values(rows));
  await insertAll(cards, (rows) => tx.insert(s.cardTerms).values(rows));
  added.accounts = accountRows.length;

  const tagIds = new Map((await tx.select().from(s.tag)).map((t) => [t.name, t.id]));
  const newTags = [...new Set(plan.transactions.flatMap((t) => t.tags))]
    .filter((name) => !tagIds.has(name))
    .map((name) => ({ id: randomUUID(), workspaceId, name }));
  for (const t of newTags) tagIds.set(t.name, t.id);
  await insertAll(newTags, (rows) => tx.insert(s.tag).values(rows));

  const transactionIds = new Map<string, string>();
  const transactionRows = [];
  const postingRows = [];
  const tagRows = [];
  for (const t of plan.transactions) {
    const contentHash = hash([t.localDate, t.description, t.note, t.postings]);
    const existing = t.externalIds.map((e) => known.get(e)).find((e) => e !== undefined);
    if (existing) {
      for (const e of t.externalIds) transactionIds.set(e, existing.entityId);
      if (existing.contentHash !== contentHash) changed.push(`${t.localDate} ${t.description}`);
      continue;
    }
    const id = randomUUID();
    transactionRows.push({
      id,
      workspaceId,
      type: t.type,
      localDate: t.localDate,
      occurredAt: t.occurredAt,
      description: t.description,
      note: t.note,
      source: SOURCE,
    });
    for (const p of t.postings) {
      postingRows.push({
        workspaceId,
        transactionId: id,
        accountId: accountIds.get(p.accountId)!,
        amount: p.amount,
        currency: plan.baseCurrency,
      });
    }
    for (const name of new Set(t.tags))
      tagRows.push({ workspaceId, transactionId: id, tagId: tagIds.get(name)! });
    for (const externalId of t.externalIds) {
      transactionIds.set(externalId, id);
      items.push({ externalId, entity: 'transaction', entityId: id, contentHash });
    }
  }
  await insertAll(transactionRows, (rows) => tx.insert(s.transaction).values(rows));
  await insertAll(postingRows, (rows) => tx.insert(s.posting).values(rows));
  await insertAll(tagRows, (rows) => tx.insert(s.transactionTag).values(rows));
  added.transactions = transactionRows.length;

  for (const { rule } of plan.rules) {
    const externalId = `rule:${rule.id}`;
    const contentHash = hash([rule.name, rule.versions, rule.pauses]);
    const existing = known.get(externalId);
    const ruleId = existing?.entityId ?? randomUUID();
    if (existing) {
      if (existing.contentHash !== contentHash) changed.push(`Recurring payment "${rule.name}"`);
    } else {
      await tx
        .insert(s.recurringRule)
        .values({ id: ruleId, workspaceId, name: rule.name, count: rule.count ?? null });
      await tx.insert(s.ruleVersion).values(
        rule.versions.map((v) => ({
          ...v,
          workspaceId,
          ruleId,
          accountId: accountIds.get(v.accountId)!,
          categoryId: accountIds.get(v.categoryId)!,
        })),
      );
      if (rule.pauses.length)
        await tx
          .insert(s.rulePause)
          .values(rule.pauses.map((p) => ({ ...p, workspaceId, ruleId })));
      items.push({ externalId, entity: 'recurring_rule', entityId: ruleId, contentHash });
      added.rules++;
    }
    if (rule.occurrences.length) {
      const inserted = await tx
        .insert(s.occurrence)
        .values(
          rule.occurrences.map((o) => ({
            workspaceId,
            ruleId,
            seq: o.seq,
            dueDate: dueDate(rule, o.seq),
            status: o.status,
            skipReason: o.skipReason ?? null,
            transactionId: o.transactionId ? transactionIds.get(o.transactionId)! : null,
            overrideAmount: o.overrides?.amount ?? null,
            overrideDate: o.overrides?.date ?? null,
            overrideAccountId: o.overrides?.accountId
              ? accountIds.get(o.overrides.accountId)!
              : null,
            overrideCategoryId: o.overrides?.categoryId
              ? accountIds.get(o.overrides.categoryId)!
              : null,
          })),
        )
        .onConflictDoNothing({ target: [s.occurrence.ruleId, s.occurrence.seq] })
        .returning({ id: s.occurrence.id });
      added.occurrences += inserted.length;
    }
  }

  if (items.length) {
    const batchId = randomUUID();
    await tx.insert(s.importBatch).values({
      id: batchId,
      workspaceId,
      source: SOURCE,
      exportId: plan.exportId,
      summary: added,
    });
    await insertAll(items, (rows) =>
      tx
        .insert(s.importItem)
        .values(rows.map((r) => ({ ...r, workspaceId, source: SOURCE, batchId }))),
    );
  }
  return { added, changed };
}

/** PostgreSQL limits the number of parameters in one statement. */
async function insertAll<T>(
  rows: T[],
  insert: (chunk: T[]) => PromiseLike<unknown>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += 1000) await insert(rows.slice(i, i + 1000));
}
