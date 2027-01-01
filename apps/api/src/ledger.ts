import type { Charge, Posting } from '@mullu/core';
import {
  addMonths,
  adjustment,
  chargedExpense,
  chargedIncome,
  chargesIn,
  LedgerError,
  localDate,
  totalOf,
  transfer,
} from '@mullu/core';
import type { Tx } from '@mullu/db';
import { accountBalances, schema } from '@mullu/db';
import type {
  accountChange,
  balanceChange,
  categoryChange,
  newAccount,
  newCategory,
  newRecord,
  recordChange,
} from '@mullu/schemas/requests';
import { isDebt } from '@mullu/schemas';
import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import { addPlan, purchaseChanged, purchaseDeleted } from './installments.ts';
import { setShares } from './owed.ts';
import { categoryOfExpense, followCategory } from './paybacks.ts';

/*
 * Every change to the ledger. Each function runs inside one workspace and one database
 * transaction, so it is saved whole or not at all.
 */

const {
  account,
  accountImage,
  goal,
  installmentPlan,
  occurrence,
  payer,
  posting,
  recurringRule,
  ruleVersion,
  transaction,
  workspace,
} = schema;
export type Row = typeof account.$inferSelect;

export async function today(tx: Tx): Promise<string> {
  const [found] = await tx.select({ timeZone: workspace.timeZone }).from(workspace);
  if (!found) throw new AppError('no-workspace');
  return localDate(new Date(), found.timeZone);
}

export async function load(tx: Tx, ids: string[]): Promise<(id: string) => Row> {
  const rows = await tx.select().from(account).where(inArray(account.id, ids));
  return (id) => {
    const row = rows.find((r) => r.id === id);
    if (!row) throw new AppError('not-found');
    return row;
  };
}

/** An account that holds or owes money, and not a category. */
export async function moneyAccount(tx: Tx, id: string): Promise<Row> {
  return holdsMoney((await load(tx, [id]))(id));
}

const holdsMoney = (row: Row) => {
  if (row.class !== 'asset' && row.class !== 'liability') throw new AppError('invalid');
  return row;
};
const isCategory = (row: Row, type: 'expense' | 'income') => {
  if (row.class !== type) throw new AppError('invalid');
  return row;
};

/** Money that comes in is income or, when others pay for something, less spending (ADR-0012). */
const canReceive = (row: Row) => {
  if (row.class !== 'income') isCategory(row, 'expense');
};

/** The two sides of a payment: an account, and a category or the account that receives. */
export async function assertSides(
  tx: Tx,
  type: 'expense' | 'income' | 'transfer',
  accountId: string,
  other: string,
) {
  const find = await load(tx, [accountId, other]);
  holdsMoney(find(accountId));
  if (type === 'transfer') holdsMoney(find(other));
  else isCategory(find(other), type);
  if (accountId === other) throw new AppError('invalid');
  if (find(accountId).currency !== find(other).currency) throw new AppError('currency-mismatch');
}

/**
 * Each charge goes to its own spending category. What others pay for an expense has none, because
 * everything in it lowers that spending (ADR-0014).
 */
export function assertCharges(
  find: (id: string) => Row,
  type: 'expense' | 'income' | 'transfer',
  charges: Charge[] = [],
  categoryId?: string,
) {
  // A transfer has one fee at most, and a series keeps it here.
  if (type === 'transfer' && (charges.length > 1 || charges.some((c) => 'rate' in c)))
    throw new AppError('invalid');
  if (charges.length && type === 'income' && categoryId) isCategory(find(categoryId), 'income');
  for (const { categoryId } of charges) isCategory(find(categoryId), 'expense');
}
export const idsOf = (charges: Charge[] = []) => charges.map((c) => c.categoryId);

/** Saves a transaction. False when this exact ID was saved before. */
export async function save(
  tx: Tx,
  workspaceId: string,
  row: Omit<typeof transaction.$inferInsert, 'workspaceId'> & { id: string },
  postings: Posting[],
  find: (id: string) => Row,
): Promise<boolean> {
  const currencies = new Set(postings.map((p) => find(p.accountId).currency));
  if (currencies.size > 1) throw new AppError('currency-mismatch');
  const inserted = await tx
    .insert(transaction)
    .values({ ...row, workspaceId })
    .onConflictDoNothing({ target: transaction.id })
    .returning({ id: transaction.id });
  if (!inserted.length) return false;
  await tx.insert(posting).values(
    postings.map((p) => ({
      workspaceId,
      transactionId: row.id,
      ...p,
      currency: find(p.accountId).currency,
    })),
  );
  return true;
}

/** A repeated request is harmless, but the same ID with other details is a mistake. */
async function assertSame(tx: Tx, id: string, postings: Posting[], date: string) {
  const [saved] = await tx.select().from(transaction).where(eq(transaction.id, id));
  if (!saved) throw new AppError('already-used');
  const lines = await tx.select().from(posting).where(eq(posting.transactionId, id));
  const text = (list: Posting[]) =>
    list
      .map((p) => `${p.accountId}:${p.amount}`)
      .sort()
      .join();
  if (saved.localDate !== date || text(lines) !== text(postings)) {
    throw new AppError('already-used');
  }
}

/** A month can be paid late, early or together with another, but only once. */
async function assertExpected(
  tx: Tx,
  recordId: string,
  { id, month }: { id: string; month: string },
) {
  const [who] = await tx.select().from(payer).where(eq(payer.id, id)).for('update');
  if (!who || who.archivedAt) throw new AppError('not-found');
  const last = addMonths(`${(await today(tx)).slice(0, 7)}-01`, 1);
  const first = `${month}-01`;
  if (first < who.since || first > last || who.skipped.includes(month))
    throw new AppError('invalid');
  const [paid] = await tx
    .select({ id: transaction.id })
    .from(transaction)
    .where(
      and(
        eq(transaction.payerId, id),
        eq(transaction.payerMonth, first),
        eq(transaction.status, 'posted'),
        ne(transaction.id, recordId),
      ),
    );
  if (paid) throw new AppError('already-recorded');
}

export async function addRecord(tx: Tx, workspaceId: string, input: z.output<typeof newRecord>) {
  if (input.date > (await today(tx))) throw new AppError('future-date');
  let postings: Posting[];
  let find: (id: string) => Row;
  try {
    if (input.type === 'transfer') {
      const { accountId, toAccountId, fee } = input;
      find = await load(tx, [accountId, toAccountId, ...(fee ? [fee.categoryId] : [])]);
      holdsMoney(find(accountId));
      holdsMoney(find(toAccountId));
      if (fee) isCategory(find(fee.categoryId), 'expense');
      postings = transfer(accountId, toAccountId, input.amount, fee);
    } else {
      const { accountId, amount, charges, paysBack } = input;
      if ((paysBack || input.payer) && input.type !== 'income') throw new AppError('invalid');
      if ((input.shares?.length || input.installments) && input.type !== 'expense')
        throw new AppError('invalid');
      if (input.payer) await assertExpected(tx, input.id, input.payer);
      const categoryId = paysBack ? await categoryOfExpense(tx, paysBack) : input.categoryId;
      find = await load(tx, [accountId, categoryId, ...idsOf(charges)]);
      assertCharges(find, input.type, charges, categoryId);
      holdsMoney(find(accountId));
      if (input.type === 'income') canReceive(find(categoryId));
      else isCategory(find(categoryId), input.type);
      postings =
        input.type === 'expense'
          ? chargedExpense(accountId, categoryId, amount, charges)
          : chargedIncome(accountId, categoryId, amount, charges);
    }
  } catch (error) {
    if (error instanceof LedgerError) throw new AppError('invalid');
    throw error;
  }
  const row = {
    id: input.id,
    type: input.type,
    localDate: input.date,
    occurredAt: new Date(),
    description: input.name,
    paysBack: input.type === 'transfer' ? null : (input.paysBack ?? null),
    ...(input.type !== 'transfer' && input.payer
      ? { payerId: input.payer.id, payerMonth: `${input.payer.month}-01` }
      : {}),
  };
  if (!(await save(tx, workspaceId, row, postings, find))) {
    await assertSame(tx, input.id, postings, input.date);
  } else if (input.type !== 'transfer') {
    if (input.shares?.length) await setShares(tx, workspaceId, input.id, input.shares);
    if (input.installments)
      await addPlan(tx, workspaceId, {
        ...input.installments,
        name: '',
        accountId: input.accountId,
        records: [input.id],
      });
  }
}

async function assertSingle(tx: Tx, id: string) {
  const [linked] = await tx
    .select({ id: occurrence.id })
    .from(occurrence)
    .where(eq(occurrence.transactionId, id));
  if (linked) throw new AppError('is-recurring');
}

/** Changes a record in place. One payment of a series is changed from the series. */
export async function changeRecord(
  tx: Tx,
  workspaceId: string,
  id: string,
  change: z.output<typeof recordChange>,
) {
  await assertSingle(tx, id);
  const [saved] = await tx
    .select()
    .from(transaction)
    .where(and(eq(transaction.id, id), eq(transaction.status, 'posted')))
    .for('update');
  if (!saved || saved.type === 'opening' || isMade(saved.type)) throw new AppError('not-found');
  // A correction is the difference on one day: delete it and correct the balance again.
  if (saved.type === 'adjustment') throw new AppError('invalid');
  if (change.date && change.date > (await today(tx))) throw new AppError('future-date');

  const { paysBack } = change;
  if (paysBack !== undefined && saved.type !== 'income') throw new AppError('invalid');
  // Its category is the one of the expense.
  if (change.categoryId && (paysBack ?? (paysBack === undefined && saved.paysBack)))
    throw new AppError('invalid');

  const moves =
    paysBack !== undefined ||
    change.amount !== undefined ||
    change.accountId !== undefined ||
    change.toAccountId !== undefined ||
    change.categoryId !== undefined ||
    change.charges !== undefined ||
    change.fee !== undefined;
  if (moves) {
    const own = await tx
      .select({
        accountId: posting.accountId,
        amount: posting.amount,
        charge: posting.charge,
        rate: posting.rate,
        class: account.class,
      })
      .from(posting)
      .innerJoin(account, eq(account.id, posting.accountId))
      .where(eq(posting.transactionId, id));
    const category = own.find((l) => !l.charge && (l.class === 'expense' || l.class === 'income'));
    let postings: Posting[];
    let find: (id: string) => Row;
    if (saved.type === 'transfer') {
      if (change.categoryId || change.charges) throw new AppError('invalid');
      const to = own.find((l) => l !== category && l.amount > 0n);
      const from = own.find((l) => l !== category && l.amount < 0n);
      if (!to || !from || own.length !== (category ? 3 : 2)) throw new AppError('invalid');
      const accountId = change.accountId ?? from.accountId;
      const toAccountId = change.toAccountId ?? to.accountId;
      if (accountId === toAccountId) throw new AppError('invalid');
      const before = category && { categoryId: category.accountId, amount: category.amount };
      const fee = change.fee === undefined ? before : (change.fee ?? undefined);
      find = await load(tx, [accountId, toAccountId, ...(fee ? [fee.categoryId] : [])]);
      holdsMoney(find(accountId));
      holdsMoney(find(toAccountId));
      if (fee) isCategory(find(fee.categoryId), 'expense');
      postings = transfer(accountId, toAccountId, change.amount ?? to.amount, fee);
    } else {
      const before = chargesIn(own);
      const charges = change.charges ?? before;
      const money = own.find((l) => l !== category && !l.charge);
      const known = own.length === 2 + before.length;
      if (change.toAccountId || change.fee || !category || !money || !known) {
        throw new AppError('invalid');
      }
      const accountId = change.accountId ?? money.accountId;
      const categoryId = paysBack
        ? await categoryOfExpense(tx, paysBack)
        : (change.categoryId ?? category.accountId);
      find = await load(tx, [accountId, categoryId, ...idsOf(charges)]);
      assertCharges(find, saved.type, charges, categoryId);
      // An imported record may have no account, and keeps being one until it gets one.
      if (change.accountId) holdsMoney(find(accountId));
      if (saved.type === 'income') canReceive(find(categoryId));
      else if (categoryId !== category.accountId) isCategory(find(categoryId), saved.type);
      const typed = saved.type === 'expense' ? change.amount : change.amount && -change.amount;
      // Without a new amount it keeps its sign: money returned is a negative expense.
      const amount = typed ?? category.amount;
      const whole = saved.type === 'income' ? -amount : amount;
      if (charges.length && (whole <= 0n || totalOf(saved.type, whole, charges) <= 0n))
        throw new AppError('invalid');
      const charged = saved.type === 'income' ? chargedIncome : chargedExpense;
      postings = charges.length
        ? charged(accountId, categoryId, whole, charges)
        : [
            { accountId: categoryId, amount },
            { accountId, amount: -amount },
          ];
    }
    if (new Set(postings.map((p) => find(p.accountId).currency)).size > 1) {
      throw new AppError('currency-mismatch');
    }
    await tx.delete(posting).where(eq(posting.transactionId, id));
    await tx.insert(posting).values(
      postings.map((p) => ({
        workspaceId,
        transactionId: id,
        ...p,
        currency: find(p.accountId).currency,
      })),
    );
  }
  await tx
    .update(transaction)
    .set({
      localDate: change.date ?? saved.localDate,
      description: change.name ?? saved.description,
      paysBack: paysBack === undefined ? saved.paysBack : paysBack,
      updatedAt: new Date(),
    })
    .where(eq(transaction.id, id));
  if (change.categoryId && saved.type === 'expense') await followCategory(tx, id);
  const amounts = change.amount ?? change.charges ?? change.accountId;
  await purchaseChanged(tx, workspaceId, id, amounts !== undefined);
}

/** Made by the app from a plan of installments, so it only changes with it. */
const isMade = (type: string): type is 'deferral' | 'installment' =>
  type === 'deferral' || type === 'installment';

/** Moves a record to the trash, or brings it back. Nothing is erased. */
export async function setDeleted(tx: Tx, id: string, deleted: boolean) {
  await assertSingle(tx, id);
  const changed = await tx
    .update(transaction)
    .set({ status: deleted ? 'void' : 'posted', updatedAt: new Date() })
    .where(and(eq(transaction.id, id), ne(transaction.type, 'opening'), isNull(transaction.planId)))
    .returning({ id: transaction.id, workspaceId: transaction.workspaceId });
  if (!changed.length) throw new AppError('not-found');
  await purchaseDeleted(tx, changed[0]!.workspaceId, id);
}

/** Two categories side by side, or two accounts, can't share a name. */
async function assertNameFree(tx: Tx, row: Pick<Row, 'id' | 'class' | 'parentId' | 'name'>) {
  const isMoney = row.class === 'asset' || row.class === 'liability';
  const [taken] = await tx
    .select({ id: account.id })
    .from(account)
    .where(
      and(
        ne(account.id, row.id),
        isNull(account.deletedAt),
        sql`lower(${account.name}) = lower(${row.name})`,
        isMoney
          ? inArray(account.class, ['asset', 'liability'])
          : and(
              eq(account.class, row.class),
              row.parentId ? eq(account.parentId, row.parentId) : isNull(account.parentId),
            ),
      ),
    )
    .limit(1);
  if (taken) throw new AppError('name-taken');
}

async function baseCurrency(tx: Tx): Promise<string> {
  const [found] = await tx.select({ currency: workspace.baseCurrency }).from(workspace);
  if (!found) throw new AppError('no-workspace');
  return found.currency;
}

/** True when this ID already belongs to an account or category that is the same. */
async function isRepeat(tx: Tx, row: Pick<Row, 'id' | 'class' | 'name'>): Promise<boolean> {
  const [saved] = await tx.select().from(account).where(eq(account.id, row.id));
  if (!saved) return false;
  if (saved.class !== row.class || saved.name !== row.name) throw new AppError('already-used');
  return true;
}

export async function addCategory(
  tx: Tx,
  workspaceId: string,
  input: z.output<typeof newCategory>,
) {
  const { type, ...rest } = input;
  const row = { ...rest, class: type };
  if (await isRepeat(tx, row)) return;
  if (row.parentId) isCategory((await load(tx, [row.parentId]))(row.parentId), type);
  await assertNameFree(tx, row);
  const currency = await baseCurrency(tx);
  await tx.insert(account).values({ ...row, workspaceId, kind: 'category', currency });
}

export async function changeCategory(tx: Tx, id: string, change: z.output<typeof categoryChange>) {
  const saved = (await load(tx, [id]))(id);
  if (saved.kind !== 'category') throw new AppError('not-found');
  const next = {
    ...saved,
    name: change.name ?? saved.name,
    parentId: change.parentId === undefined ? saved.parentId : change.parentId,
  };
  if (next.name !== saved.name || next.parentId !== saved.parentId) await assertNameFree(tx, next);
  await tx
    .update(account)
    .set({
      name: next.name,
      parentId: next.parentId,
      // Once renamed, the name is the user's and no longer follows the language.
      starterKey: change.name === undefined ? saved.starterKey : null,
      ...(change.hidden === undefined ? {} : { archivedAt: change.hidden ? new Date() : null }),
    })
    .where(eq(account.id, id));
}

/** Creates an account, with an opening record when it already holds or owes money. */
export async function addAccount(tx: Tx, workspaceId: string, input: z.output<typeof newAccount>) {
  const debt = isDebt(input.kind);
  const row = { id: input.id, name: input.name, class: debt ? 'liability' : 'asset' } as const;
  if (await isRepeat(tx, row)) return;
  await assertNameFree(tx, { ...row, parentId: null });
  const currency = await baseCurrency(tx);
  await tx.insert(account).values({ ...row, workspaceId, kind: input.kind, currency });
  if (input.balance === 0n) return;

  const equity = await systemAccount(tx, workspaceId, 'opening', currency);
  await save(
    tx,
    workspaceId,
    { id: crypto.randomUUID(), type: 'opening', localDate: await today(tx), description: '' },
    adjustment(input.id, equity, debt ? -input.balance : input.balance),
    await load(tx, [input.id, equity]),
  );
}

const systemNames = {
  opening: 'Opening balances',
  adjustment: 'Balance adjustments',
  installments: 'Installments to come',
};
/** The other side of money that is neither income nor spending. Created when first needed. */
export async function systemAccount(
  tx: Tx,
  workspaceId: string,
  systemKey: keyof typeof systemNames,
  currency: string,
): Promise<string> {
  await tx
    .insert(account)
    .values({
      workspaceId,
      systemKey,
      currency,
      class: 'equity',
      kind: 'system',
      name: systemNames[systemKey],
    })
    .onConflictDoNothing();
  const [found] = await tx
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.systemKey, systemKey), eq(account.currency, currency)));
  return found!.id;
}

/** Makes the balance match the bank. The difference is never income or spending. */
export async function correctBalance(
  tx: Tx,
  workspaceId: string,
  accountId: string,
  input: z.output<typeof balanceChange>,
) {
  // Two corrections at once would both add the same difference.
  await tx.select().from(account).where(eq(account.id, accountId)).for('update');
  const saved = await moneyAccount(tx, accountId);
  // The answer to an earlier try was lost. Records added since then must stay counted.
  const [repeated] = await tx
    .select({ id: transaction.id })
    .from(transaction)
    .where(eq(transaction.id, input.id));
  if (repeated) return;
  const balance = (await accountBalances(tx)).find((row) => row.id === accountId)!.balance;
  const real = saved.class === 'liability' ? -input.balance : input.balance;
  if (real === balance) return;

  const type = input.record ? 'adjustment' : 'opening';
  const equity = await systemAccount(tx, workspaceId, type, saved.currency);
  const [first] = await tx
    .select({ date: transaction.localDate })
    .from(transaction)
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .where(and(eq(posting.accountId, accountId), eq(transaction.type, 'opening')))
    .orderBy(transaction.localDate)
    .limit(1);
  const localDate = (!input.record && first?.date) || (await today(tx));
  // A new line even for the starting balance, so the ledger remembers what it was.
  const saveOk = await save(
    tx,
    workspaceId,
    { id: input.id, type, localDate, description: '' },
    adjustment(accountId, equity, real - balance),
    await load(tx, [accountId, equity]),
  );
  if (!saveOk) throw new AppError('already-used');
}

/** A goal would lose its money, and what still happens every month would go on in an account that is not there. */
async function assertNotInUse(tx: Tx, id: string) {
  const [person] = await tx
    .select({ id: payer.id })
    .from(payer)
    .where(and(eq(payer.accountId, id), isNull(payer.archivedAt)))
    .limit(1);
  const [saving] = await tx
    .select({ id: goal.id })
    .from(goal)
    .where(and(eq(goal.accountId, id), isNull(goal.archivedAt)))
    .limit(1);
  // `category_id` is the account that receives, in a transfer. Only the last version goes on.
  const [rule] = await tx
    .select({ id: recurringRule.id })
    .from(recurringRule)
    .innerJoin(ruleVersion, eq(ruleVersion.ruleId, recurringRule.id))
    .where(
      and(
        isNull(recurringRule.archivedAt),
        or(eq(ruleVersion.accountId, id), eq(ruleVersion.categoryId, id)),
        sql`${ruleVersion.fromSeq} = (select max(v.from_seq) from rule_version v where v.rule_id = ${recurringRule.id})`,
        sql`not exists (select 1 from rule_pause p where p.rule_id = ${recurringRule.id} and p.to_seq is null)`,
      ),
    )
    .limit(1);
  // Its months go on until the last one.
  const [plan] = await tx
    .select({ id: installmentPlan.id })
    .from(installmentPlan)
    .where(
      and(
        eq(installmentPlan.accountId, id),
        isNull(installmentPlan.archivedAt),
        sql`exists (select 1 from installment_purchase p join transaction t on t.id = p.transaction_id where p.plan_id = ${installmentPlan.id} and t.status = 'posted')`,
        sql`(select count(*) from transaction t where t.plan_id = ${installmentPlan.id} and t.type = 'installment') < ${installmentPlan.count}`,
      ),
    )
    .limit(1);
  if (person || saving || rule || plan) throw new AppError('account-in-use');
}

export async function changeAccount(tx: Tx, id: string, change: z.output<typeof accountChange>) {
  const saved = await moneyAccount(tx, id);
  const isNew = change.name !== undefined && change.name !== saved.name;
  // Another account may have taken its name while it was deleted.
  if (isNew || (change.deleted === false && saved.deletedAt)) {
    await assertNameFree(tx, { ...saved, name: change.name ?? saved.name });
  }
  if (change.deleted) await assertNotInUse(tx, id);
  // Money held can't turn into money owed: every record would change its meaning.
  if (change.kind && isDebt(change.kind) !== (saved.class === 'liability')) {
    throw new AppError('invalid');
  }
  if (change.isDefault) {
    await tx.update(account).set({ isDefault: false }).where(eq(account.isDefault, true));
  }
  await tx
    .update(account)
    .set({
      name: change.name ?? saved.name,
      isDefault: change.hidden || change.deleted ? false : (change.isDefault ?? saved.isDefault),
      inTotal: change.inTotal ?? saved.inTotal,
      kind: change.kind ?? saved.kind,
      icon: change.icon ?? saved.icon,
      color: change.color ?? saved.color,
      ...(change.hidden === undefined ? {} : { archivedAt: change.hidden ? new Date() : null }),
      ...(change.deleted === undefined ? {} : { deletedAt: change.deleted ? new Date() : null }),
    })
    .where(eq(account.id, id));

  if (change.image === undefined) return;
  await tx.delete(accountImage).where(eq(accountImage.accountId, id));
  if (change.image === null) return;
  const data = Buffer.from(change.image, 'base64');
  // The first bytes of every JPEG. Other formats, such as SVG, can carry scripts.
  if (data.length > 40_960 || data.subarray(0, 3).toString('hex') !== 'ffd8ff') {
    throw new AppError('invalid');
  }
  await tx.insert(accountImage).values({ workspaceId: saved.workspaceId, accountId: id, data });
}

export async function readImage(tx: Tx, id: string): Promise<Buffer> {
  const [found] = await tx.select().from(accountImage).where(eq(accountImage.id, id));
  if (!found) throw new AppError('not-found');
  return found.data;
}
