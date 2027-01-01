import type { Charge, Posting, Rule, Scope, TimelineEntry } from '@mullu/core';
import {
  addDays,
  addMonths,
  chargedExpense,
  chargedIncome,
  chargesIn,
  createRule,
  dueDate,
  edit,
  LedgerError,
  markPosted,
  occurrenceAt,
  RecurrenceError,
  restore,
  resume,
  sameCharges,
  skip,
  stop,
  timeline,
  totalOf,
  transfer,
} from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type {
  ChangePreview,
  ErrorCode,
  PaidBack,
  Payment,
  Repeat,
  RuleDetail,
  RuleSummary,
} from '@mullu/schemas';
import { scopes } from '@mullu/schemas';
import type {
  editPayment,
  newRule,
  newRuleFromRecord,
  paymentChange,
  recordPayment,
  ruleChange,
  skipPayment,
} from '@mullu/schemas/requests';
import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from './errors.ts';
import type { Row } from './ledger.ts';
import { followCategory, paidBackFor } from './paybacks.ts';
import { addRecord, assertCharges, assertSides, idsOf, load, save, today } from './ledger.ts';
import { DAYS_AHEAD } from './until-paid.ts';

/*
 * Recurring payments. `@mullu/core` decides what a change does to the series; this file keeps the
 * series and the ledger in step. Every change remembers how things were, so it can be undone.
 */

const { account, occurrence, posting, recurringRule, rulePause, ruleVersion, transaction } = schema;

/** The rows of one series, as they are stored. */
interface Rows {
  name: string;
  autoFrom: string | null;
  versions: Omit<typeof ruleVersion.$inferSelect, 'workspaceId' | 'ruleId'>[];
  pauses: { fromSeq: number; toSeq: number | null }[];
  occurrences: Omit<typeof occurrence.$inferSelect, 'id' | 'workspaceId' | 'ruleId'>[];
}
interface SavedTransaction {
  id: string;
  status: typeof transaction.$inferSelect.status;
  localDate: string;
  postings: Posting[];
}
/** What Undo needs. Kept as JSON, with amounts as text. */
interface Undo {
  change: string;
  /** Null when the change created the series. */
  before: Rows | null;
  /** Transactions the change recorded. */
  created: string[];
  /** Transactions it changed, as they were. */
  transactions: SavedTransaction[];
}
interface Stored {
  id: string;
  rows: Rows;
  rule: Rule;
  undo: Undo | null;
}

const amounts = new Set(['amount', 'overrideAmount']);
const toJson = (undo: Undo): unknown =>
  JSON.parse(JSON.stringify(undo, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)));
const fromJson = (value: unknown): Undo | null =>
  JSON.parse(JSON.stringify(value ?? null), (key, v: unknown) =>
    amounts.has(key) && typeof v === 'string' ? BigInt(v) : v,
  ) as Undo | null;

function toRule(id: string, rows: Rows, reconciled: Set<string>): Rule {
  return {
    id,
    name: rows.name,
    versions: rows.versions,
    pauses: rows.pauses,
    occurrences: rows.occurrences.map((o) => {
      const overrides = {
        ...(o.overrideAmount === null ? {} : { amount: o.overrideAmount }),
        ...(o.overrideAccountId === null ? {} : { accountId: o.overrideAccountId }),
        ...(o.overrideCategoryId === null ? {} : { categoryId: o.overrideCategoryId }),
        ...(o.overrideCharges ? { charges: o.overrideCharges } : {}),
        ...(o.overrideDate === null ? {} : { date: o.overrideDate }),
      };
      return {
        seq: o.seq,
        status: o.status,
        ...(Object.keys(overrides).length ? { overrides } : {}),
        ...(o.skipReason === null ? {} : { skipReason: o.skipReason }),
        ...(o.transactionId === null
          ? {}
          : { transactionId: o.transactionId, reconciled: reconciled.has(o.transactionId) }),
      };
    }),
  };
}

function omit<T extends object, K extends keyof T>(row: T, ...keys: K[]): Omit<T, K> {
  const rest = { ...row };
  for (const key of keys) delete rest[key];
  return rest;
}

const toRows = (rule: Rule, autoFrom: string | null): Rows => ({
  name: rule.name,
  autoFrom,
  versions: rule.versions.map((v) => ({ ...v, charges: v.charges ?? [] })),
  pauses: rule.pauses,
  occurrences: rule.occurrences.map((o) => ({
    seq: o.seq,
    dueDate: dueDate(rule, o.seq),
    status: o.status,
    skipReason: o.skipReason ?? null,
    transactionId: o.transactionId ?? null,
    overrideAmount: o.overrides?.amount ?? null,
    overrideDate: o.overrides?.date ?? null,
    overrideAccountId: o.overrides?.accountId ?? null,
    overrideCategoryId: o.overrides?.categoryId ?? null,
    overrideCharges: o.overrides?.charges ?? null,
  })),
});

async function loadRules(tx: Tx, id?: string): Promise<Stored[]> {
  const rules = await tx
    .select()
    .from(recurringRule)
    .where(and(isNull(recurringRule.archivedAt), id ? eq(recurringRule.id, id) : undefined))
    .orderBy(recurringRule.createdAt, recurringRule.id);
  if (!rules.length) return [];
  const versions = await tx
    .select()
    .from(ruleVersion)
    .where(id ? eq(ruleVersion.ruleId, id) : undefined)
    .orderBy(ruleVersion.fromSeq);
  const pauses = await tx
    .select()
    .from(rulePause)
    .where(id ? eq(rulePause.ruleId, id) : undefined)
    .orderBy(rulePause.fromSeq);
  const occurrences = await tx
    .select()
    .from(occurrence)
    .where(id ? eq(occurrence.ruleId, id) : undefined)
    .orderBy(occurrence.seq);
  const reconciled = await tx
    .selectDistinct({ id: posting.transactionId })
    .from(posting)
    .where(isNotNull(posting.reconciledAt));
  const locked = new Set(reconciled.map((row) => row.id));

  return rules.map((r) => {
    const own = <T extends { ruleId: string }>(list: T[]) => list.filter((x) => x.ruleId === r.id);
    const rows: Rows = {
      name: r.name,
      autoFrom: r.autoFrom,
      versions: own(versions).map((v) => omit(v, 'workspaceId', 'ruleId')),
      pauses: own(pauses).map(({ fromSeq, toSeq }) => ({ fromSeq, toSeq })),
      occurrences: own(occurrences).map((o) => omit(o, 'id', 'workspaceId', 'ruleId')),
    };
    const rule = toRule(r.id, rows, locked);
    return {
      id: r.id,
      rows,
      rule: r.count === null ? rule : { ...rule, count: r.count },
      undo: fromJson(r.undo),
    };
  });
}

async function writeRows(tx: Tx, workspaceId: string, ruleId: string, rows: Rows, undo?: Undo) {
  const { name, autoFrom, versions, pauses, occurrences } = rows;
  await tx
    .update(recurringRule)
    .set({ name, autoFrom, undo: undo ? toJson(undo) : null })
    .where(eq(recurringRule.id, ruleId));
  const key = { workspaceId, ruleId };
  await tx.delete(ruleVersion).where(eq(ruleVersion.ruleId, ruleId));
  await tx.delete(rulePause).where(eq(rulePause.ruleId, ruleId));
  await tx.delete(occurrence).where(eq(occurrence.ruleId, ruleId));
  await tx.insert(ruleVersion).values(versions.map((v) => ({ ...v, ...key })));
  if (pauses.length) await tx.insert(rulePause).values(pauses.map((p) => ({ ...p, ...key })));
  if (occurrences.length)
    await tx.insert(occurrence).values(occurrences.map((o) => ({ ...o, ...key })));
}

const plain = (postings: Required<Posting>[]): Posting[] =>
  postings.map(({ accountId, amount, charge, rate }) => ({ accountId, amount, charge, rate }));

async function replacePostings(tx: Tx, workspaceId: string, id: string, postings: Posting[]) {
  const find = await load(
    tx,
    postings.map((p) => p.accountId),
  );
  await tx.delete(posting).where(eq(posting.transactionId, id));
  await tx.insert(posting).values(
    postings.map((p) => ({
      ...p,
      workspaceId,
      transactionId: id,
      currency: find(p.accountId).currency,
    })),
  );
}

/** What a change does to the ledger, remembering what each transaction was. */
class Ledger {
  readonly created: string[] = [];
  readonly before = new Map<string, SavedTransaction>();
  constructor(
    private readonly tx: Tx,
    private readonly workspaceId: string,
  ) {}

  private async remember(id: string) {
    if (this.before.has(id) || this.created.includes(id)) return;
    const [row] = await this.tx.select().from(transaction).where(eq(transaction.id, id));
    if (!row) throw new AppError('not-found');
    const own = await this.tx.select().from(posting).where(eq(posting.transactionId, id));
    const { status, localDate } = row;
    this.before.set(id, { id, status, localDate, postings: plain(own) });
  }

  async setStatus(id: string, status: 'posted' | 'void') {
    await this.remember(id);
    await this.tx
      .update(transaction)
      .set({ status, updatedAt: new Date() })
      .where(eq(transaction.id, id));
  }

  /** Records a payment. The record copies the name, so it never depends on the series. */
  async record(rule: Rule, entry: TimelineEntry, id: string) {
    const find = await load(this.tx, [entry.accountId, entry.categoryId, ...idsOf(entry.charges)]);
    const { type, postings } = lines(entry, find(entry.categoryId));
    const row = { id, type, localDate: entry.date, description: rule.name };
    if (
      !(await save(this.tx, this.workspaceId, { ...row, occurredAt: new Date() }, postings, find))
    )
      throw new AppError('already-used');
    this.created.push(id);
  }

  async rewrite(id: string, entry: TimelineEntry) {
    await this.remember(id);
    const find = await load(this.tx, [entry.accountId, entry.categoryId, ...idsOf(entry.charges)]);
    await replacePostings(
      this.tx,
      this.workspaceId,
      id,
      lines(entry, find(entry.categoryId)).postings,
    );
    await this.tx
      .update(transaction)
      .set({ localDate: entry.date, updatedAt: new Date() })
      .where(eq(transaction.id, id));
    await followCategory(this.tx, id);
  }
}

/** `categoryId` is the other side of a payment: its category or, in a transfer, where it goes. */
const typeOf = (other: Pick<Row, 'class'>): Payment['type'] =>
  other.class === 'expense' || other.class === 'income' ? other.class : 'transfer';

/** The fee of a transfer. It is posted like in any other one, not as a charge. */
const feeIn = (charges: Charge[] = []) => {
  const fee = charges.find((c) => 'cents' in c);
  return fee && { categoryId: fee.categoryId, amount: BigInt(fee.cents) };
};
const feeAsCharge = (fee: { categoryId: string; amount: bigint }): Charge => ({
  categoryId: fee.categoryId,
  cents: String(fee.amount),
});

function lines({ accountId, categoryId, amount, charges }: TimelineEntry, other: Row) {
  const type = typeOf(other);
  const postings =
    type === 'transfer'
      ? transfer(accountId, categoryId, amount, feeIn(charges))
      : type === 'income'
        ? chargedIncome(accountId, categoryId, amount, charges)
        : chargedExpense(accountId, categoryId, amount, charges);
  return { type, postings };
}

interface Draft {
  rule: Rule;
  autoFrom: string | null;
}

/** Records what is due in a series that records itself. */
async function catchUp(draft: Draft, date: string, ledger: Ledger): Promise<Draft> {
  let { rule } = draft;
  if (!draft.autoFrom) return draft;
  for (const entry of dueNow(draft, date)) {
    const id = crypto.randomUUID();
    await ledger.record(rule, entry, id);
    rule = markPosted(rule, entry.seq, id);
  }
  return { ...draft, rule };
}
const dueNow = ({ rule, autoFrom }: Draft, date: string) =>
  autoFrom
    ? timeline(rule, date).filter(
        (e) => e.status === 'pending' && e.date >= autoFrom && e.date <= date,
      )
    : [];

async function lockRule(tx: Tx, id: string): Promise<Stored> {
  await tx.select().from(recurringRule).where(eq(recurringRule.id, id)).for('update');
  const [stored] = await loadRules(tx, id);
  if (!stored) throw new AppError('not-found');
  return stored;
}

/** Errors of the series, as codes the app can explain. */
export function explain(error: unknown): ErrorCode | undefined {
  if (error instanceof AppError) return error.code;
  if (error instanceof LedgerError) return 'invalid';
  if (!(error instanceof RecurrenceError)) return undefined;
  if (error.code === 'date-too-early' || error.code === 'already-recorded') return error.code;
  return 'invalid';
}

/**
 * An income can't be less than its charges. A series that records itself would fail every time the
 * app is opened, so no payment of it may be like that.
 */
async function assertArrives(tx: Tx, rule: Rule) {
  const { categoryId } = rule.versions[0]!;
  if (typeOf((await load(tx, [categoryId]))(categoryId)) !== 'income') return;
  const all = [...rule.versions, ...rule.occurrences.map((o) => occurrenceAt(rule, o.seq))];
  if (all.some((e) => totalOf('income', e.amount, e.charges) <= 0n)) throw new AppError('invalid');
}

async function changeRule(
  tx: Tx,
  workspaceId: string,
  id: string,
  change: string,
  work: (draft: Draft, ledger: Ledger, date: string) => Draft | Promise<Draft>,
) {
  const stored = await lockRule(tx, id);
  if (stored.undo?.change === change) return; // The answer to an earlier try was lost.
  const ledger = new Ledger(tx, workspaceId);
  const date = await today(tx);
  const draft = await work({ rule: stored.rule, autoFrom: stored.rows.autoFrom }, ledger, date);
  await assertArrives(tx, draft.rule);
  const next = await catchUp(draft, date, ledger);
  await writeRows(tx, workspaceId, id, toRows(next.rule, next.autoFrom), {
    change,
    before: stored.rows,
    created: ledger.created,
    transactions: [...ledger.before.values()],
  });
}

/**
 * Deletes a series for good. Its records stay as ordinary ones, because each has its own name,
 * category and amount. Undo needs the row, so it is archived and lets go of its records.
 */
export async function deleteRule(tx: Tx, workspaceId: string, id: string, change: string) {
  const [row] = await tx.select().from(recurringRule).where(eq(recurringRule.id, id)).for('update');
  if (row?.archivedAt && fromJson(row.undo)?.change === change) return;
  const { rows } = await lockRule(tx, id);
  await writeRows(
    tx,
    workspaceId,
    id,
    { ...rows, occurrences: [] },
    { change, before: rows, created: [], transactions: [] },
  );
  await tx.update(recurringRule).set({ archivedAt: new Date() }).where(eq(recurringRule.id, id));
}

/** The records of a deleted series are ordinary: they may have been deleted or repeated since. */
async function assertUntouched(tx: Tx, rows: Rows) {
  const links = rows.occurrences.flatMap(({ transactionId, status }) =>
    transactionId ? [{ transactionId, status: status === 'posted' ? 'posted' : 'void' }] : [],
  );
  if (!links.length) return;
  const ids = links.map((l) => l.transactionId);
  const now = await tx
    .select({ id: transaction.id, status: transaction.status, linked: occurrence.id })
    .from(transaction)
    .leftJoin(occurrence, eq(occurrence.transactionId, transaction.id))
    .where(inArray(transaction.id, ids));
  for (const { transactionId, status } of links) {
    const found = now.find((r) => r.id === transactionId);
    if (found?.status !== status || found.linked) throw new AppError('undo-late');
  }
}

/** Takes back the last change of a series, and only that one. */
export async function undoChange(tx: Tx, workspaceId: string, id: string, change: string) {
  const [row] = await tx.select().from(recurringRule).where(eq(recurringRule.id, id)).for('update');
  if (!row) throw new AppError('not-found');
  const undo = fromJson(row.undo);
  if (undo?.change !== change) throw new AppError('undo-late');
  if (row.archivedAt && undo.before) {
    await assertUntouched(tx, undo.before);
    await tx.update(recurringRule).set({ archivedAt: null }).where(eq(recurringRule.id, id));
  }
  if (undo.before) await writeRows(tx, workspaceId, id, undo.before);
  else {
    await tx.delete(occurrence).where(eq(occurrence.ruleId, id));
    await tx.delete(rulePause).where(eq(rulePause.ruleId, id));
    await tx.delete(ruleVersion).where(eq(ruleVersion.ruleId, id));
    await tx.delete(recurringRule).where(eq(recurringRule.id, id));
  }
  if (undo.created.length)
    await tx
      .update(transaction)
      .set({ status: 'void', updatedAt: new Date() })
      .where(inArray(transaction.id, undo.created));
  for (const { id: transactionId, status, localDate, postings } of undo.transactions) {
    await replacePostings(tx, workspaceId, transactionId, postings);
    await tx
      .update(transaction)
      .set({ status, localDate, updatedAt: new Date() })
      .where(eq(transaction.id, transactionId));
    await followCategory(tx, transactionId);
  }
}

const unitOf = (repeat: Repeat) => {
  const [unit, every] = repeat.split(':') as ['week' | 'month' | 'year', string];
  return { unit, every: Number(every) };
};

/** Creates a series from its first payment, which is recorded unless it is still to come. */
export async function addRule(tx: Tx, workspaceId: string, input: z.output<typeof newRule>) {
  const { record } = input;
  if (await isKnown(tx, input.id)) return;
  const date = await today(tx);
  if (!record.name) throw new AppError('invalid');
  // Each payment is for one expense, so it can't repeat by itself.
  if (record.type !== 'transfer' && (record.paysBack || record.payer))
    throw new AppError('invalid');
  if (record.date > addMonths(date, 24)) throw new AppError('invalid');
  const other = record.type === 'transfer' ? record.toAccountId : record.categoryId;
  await assertSides(tx, record.type, record.accountId, other);
  const charges =
    record.type === 'transfer' ? record.fee && [feeAsCharge(record.fee)] : record.charges;
  assertCharges(await load(tx, idsOf(charges)), record.type, charges);
  let rule = createRule({
    id: input.id,
    name: record.name,
    firstDate: record.date,
    ...unitOf(input.repeat),
    amount: record.amount,
    accountId: record.accountId,
    categoryId: other,
    ...(charges ? { charges } : {}),
  });
  await assertArrives(tx, rule);
  const created: string[] = [];
  if (record.date <= date) {
    await addRecord(tx, workspaceId, record);
    rule = markPosted(rule, 0, record.id);
    created.push(record.id);
  }
  await insertRule(tx, workspaceId, rule, input, date, created);
}

/** Turns a saved record into the first payment of a series. */
export async function repeatRecord(
  tx: Tx,
  workspaceId: string,
  recordId: string,
  input: z.output<typeof newRuleFromRecord> & { name: string },
) {
  if (await isKnown(tx, input.id)) return;
  const [row] = await tx
    .select()
    .from(transaction)
    .where(and(eq(transaction.id, recordId), eq(transaction.status, 'posted')));
  if (!row) throw new AppError('not-found');
  const [linked] = await tx
    .select({ id: occurrence.id })
    .from(occurrence)
    .where(eq(occurrence.transactionId, recordId));
  if (linked) throw new AppError('is-recurring');
  const all = await tx
    .select({
      accountId: posting.accountId,
      amount: posting.amount,
      charge: posting.charge,
      rate: posting.rate,
      class: account.class,
    })
    .from(posting)
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(eq(posting.transactionId, recordId));
  const fee = row.type === 'transfer' ? all.find((l) => l.class === 'expense') : undefined;
  const charges = fee
    ? [feeAsCharge({ categoryId: fee.accountId, amount: fee.amount })]
    : chargesIn(all);
  const own = all.filter((l) => !l.charge && l !== fee);
  const holds = (line: (typeof own)[number]) =>
    line.class === 'asset' || line.class === 'liability';
  const other =
    row.type === 'transfer' ? own.find((l) => l.amount > 0n) : own.find((l) => !holds(l));
  const money = own.find((l) => l !== other);
  // A refund or a record without an account can't be repeated as it is.
  if (own.length !== 2 || !money || !other || !holds(money)) throw new AppError('invalid');
  if (row.type === 'expense' ? money.amount > 0n : row.type === 'income' && money.amount < 0n)
    throw new AppError('invalid');
  if (row.type !== typeOf(other)) throw new AppError('invalid');
  const rule = createRule({
    id: input.id,
    name: row.description || input.name,
    firstDate: row.localDate,
    ...unitOf(input.repeat),
    amount: other.amount < 0n ? -other.amount : other.amount,
    accountId: money.accountId,
    categoryId: other.accountId,
    charges,
  });
  const posted = markPosted(rule, 0, recordId);
  await insertRule(tx, workspaceId, posted, input, await today(tx), []);
}

async function isKnown(tx: Tx, id: string) {
  const found = await tx
    .select({ id: recurringRule.id })
    .from(recurringRule)
    .where(eq(recurringRule.id, id));
  return found.length > 0;
}

async function insertRule(
  tx: Tx,
  workspaceId: string,
  rule: Rule,
  input: { change: string; auto: boolean },
  date: string,
  created: string[],
) {
  await tx.insert(recurringRule).values({ id: rule.id, workspaceId, name: rule.name });
  const ledger = new Ledger(tx, workspaceId);
  // Months before today may already be in the balance the user typed, so those are asked for.
  const next = await catchUp({ rule, autoFrom: input.auto ? date : null }, date, ledger);
  await writeRows(tx, workspaceId, rule.id, toRows(next.rule, next.autoFrom), {
    change: input.change,
    before: null,
    created: [...created, ...ledger.created],
    transactions: [],
  });
}

/** What a series is from its next payment on. The past keeps its name, amount and date. */
export function updateRule(
  tx: Tx,
  workspaceId: string,
  id: string,
  input: z.output<typeof ruleChange>,
) {
  return changeRule(tx, workspaceId, id, input.change, (draft, _ledger, date) => {
    let { rule, autoFrom } = draft;
    if (input.name !== undefined) rule = { ...rule, name: input.name };
    if (input.auto !== undefined) autoFrom = input.auto ? (autoFrom ?? date) : null;
    const last = rule.versions.at(-1)!;
    const repeat = input.repeat && unitOf(input.repeat);
    const changes = {
      ...(repeat && (repeat.unit !== last.unit || repeat.every !== last.every) ? { repeat } : {}),
      ...(input.amount === undefined ? {} : { amount: input.amount }),
      ...(input.date === undefined ? {} : { dueDate: input.date }),
    };
    if (Object.keys(changes).length) {
      const from = nextPending(rule, date);
      if (!from || (input.date && input.date > addMonths(date, 24))) throw new AppError('invalid');
      rule = edit(rule, from.seq, 'future', changes).rule;
    }
    return { rule, autoFrom };
  });
}

export const stopRule = (tx: Tx, workspaceId: string, id: string, change: string) =>
  changeRule(tx, workspaceId, id, change, (draft, _ledger, date) => {
    const from = nextPending(draft.rule, date);
    return from ? { ...draft, rule: stop(draft.rule, from.seq) } : draft;
  });

/** Starts again with the first payment from today on. The stopped ones are not charged. */
export const resumeRule = (tx: Tx, workspaceId: string, id: string, change: string) =>
  changeRule(tx, workspaceId, id, change, (draft, _ledger, date) => {
    const open = draft.rule.pauses.find((p) => p.toSeq === null);
    if (!open) return draft;
    let seq = open.fromSeq;
    while (dueDate(draft.rule, seq) < date) seq++;
    return { ...draft, rule: resume(draft.rule, seq) };
  });

type Fields = z.output<typeof paymentChange>;
/** Checks the new values against the ledger, and names them as the series does. */
async function toChange(tx: Tx, rule: Rule, seq: number, fields: Fields) {
  const now = occurrenceAt(rule, seq);
  const type = typeOf((await load(tx, [now.categoryId]))(now.categoryId));
  const accountId = fields.accountId ?? now.accountId;
  const other = (type === 'transfer' ? fields.toAccountId : fields.categoryId) ?? now.categoryId;
  if (accountId !== now.accountId || other !== now.categoryId)
    await assertSides(tx, type, accountId, other);
  const { charges } = fields;
  if (charges) assertCharges(await load(tx, idsOf(charges)), type, charges);
  return {
    ...(fields.amount === undefined || fields.amount === now.amount
      ? {}
      : { amount: fields.amount }),
    ...(fields.date === undefined || fields.date === now.date ? {} : { dueDate: fields.date }),
    ...(accountId === now.accountId ? {} : { accountId }),
    ...(other === now.categoryId ? {} : { categoryId: other }),
    ...(!charges || sameCharges(charges, now.charges) ? {} : { charges }),
  };
}
type PaymentEdit = Awaited<ReturnType<typeof toChange>>;

function editSeries(rule: Rule, seq: number, scope: Scope, change: PaymentEdit, date: string) {
  const result = edit(rule, seq, scope, change);
  if (result.transactionUpdates.some((u) => u.date && u.date > date))
    throw new AppError('future-date');
  return result;
}

export function editPaymentOf(
  tx: Tx,
  workspaceId: string,
  id: string,
  seq: number,
  { change, scope, ...fields }: z.output<typeof editPayment>,
) {
  return changeRule(tx, workspaceId, id, change, async (draft, ledger, date) => {
    const changes = await toChange(tx, draft.rule, seq, fields);
    const { rule, transactionUpdates } = editSeries(draft.rule, seq, scope, changes, date);
    for (const u of transactionUpdates)
      await ledger.rewrite(u.transactionId, occurrenceAt(rule, u.seq));
    return { ...draft, rule };
  });
}

/** How many past records each choice would change. Nothing is saved. */
export async function previewChange(
  tx: Tx,
  id: string,
  seq: number,
  fields: Fields,
): Promise<ChangePreview> {
  const [stored] = await loadRules(tx, id);
  if (!stored) throw new AppError('not-found');
  const { rule } = stored;
  const date = await today(tx);
  const change = await toChange(tx, rule, seq, fields);
  return Object.fromEntries(
    scopes.map((scope) => {
      try {
        const { transactionUpdates } = editSeries(rule, seq, scope, change, date);
        return [scope, { past: transactionUpdates.length }];
      } catch (error) {
        const code = explain(error);
        if (!code) throw error;
        return [scope, { error: code }];
      }
    }),
  ) as ChangePreview;
}

/** Records a payment now. Other values, such as this month's bill, are only for this one. */
export function recordPaymentOf(
  tx: Tx,
  workspaceId: string,
  id: string,
  seq: number,
  { change, record, ...fields }: z.output<typeof recordPayment>,
) {
  return changeRule(tx, workspaceId, id, change, async (draft, ledger, date) => {
    if (occurrenceAt(draft.rule, seq).status !== 'pending') throw new AppError('already-recorded');
    if (fields.date && fields.date > date) throw new AppError('future-date');
    const changes = await toChange(tx, draft.rule, seq, fields);
    const rule = Object.keys(changes).length
      ? edit(draft.rule, seq, 'one', changes).rule
      : draft.rule;
    const entry = occurrenceAt(rule, seq);
    if (entry.date > date) throw new AppError('future-date');
    await ledger.record(rule, entry, record);
    return { ...draft, rule: markPosted(rule, seq, record) };
  });
}

/** Skips a payment and takes its record out. On a skipped one, only the reason changes. */
export function skipPaymentOf(
  tx: Tx,
  workspaceId: string,
  id: string,
  seq: number,
  { change, reason }: z.output<typeof skipPayment>,
) {
  return changeRule(tx, workspaceId, id, change, async (draft, ledger) => {
    const result = skip(draft.rule, seq, reason);
    if (result.voidTransactionId) await ledger.setStatus(result.voidTransactionId, 'void');
    const rule = {
      ...result.rule,
      occurrences: result.rule.occurrences.map((o) => {
        if (o.seq !== seq || reason === undefined) return o;
        return reason ? { ...o, skipReason: reason } : omit(o, 'skipReason');
      }),
    };
    return { ...draft, rule };
  });
}

export const restorePaymentOf = (
  tx: Tx,
  workspaceId: string,
  id: string,
  seq: number,
  change: string,
) =>
  changeRule(tx, workspaceId, id, change, async (draft, ledger) => {
    const { rule, unvoidTransactionId } = restore(draft.rule, seq);
    if (unvoidTransactionId) await ledger.setStatus(unvoidTransactionId, 'posted');
    return { ...draft, rule };
  });

/** Records what is due in every series that records itself. Runs when the app is opened. */
export async function recordDue(tx: Tx, workspaceId: string) {
  const date = await today(tx);
  for (const { id, rule, rows } of await loadRules(tx)) {
    if (!dueNow({ rule, autoFrom: rows.autoFrom }, date).length) continue;
    // Another request may be doing the same: look again once it is ours alone.
    const stored = await lockRule(tx, id);
    const draft = { rule: stored.rule, autoFrom: stored.rows.autoFrom };
    if (!dueNow(draft, date).length) continue;
    const next = await catchUp(draft, date, new Ledger(tx, workspaceId));
    await writeRows(tx, workspaceId, id, toRows(next.rule, next.autoFrom));
  }
}

// ---------------------------------------------------------------------------

// The first payment can be two years away.
const nextPending = (rule: Rule, date: string) =>
  timeline(rule, addMonths(date, 25)).find((e) => e.status === 'pending');

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);

function summarize({ rule, rows }: Stored, date: string, payment: (e: TimelineEntry) => Payment) {
  const { unit, every } = rule.versions.at(-1)!;
  const next = nextPending(rule, date);
  return {
    id: rule.id,
    name: rule.name,
    repeat: `${unit}:${every}` as Repeat,
    auto: rows.autoFrom !== null,
    stopped: rule.pauses.some((p) => p.toSeq === null),
    next: next ? payment(next) : null,
  } satisfies RuleSummary;
}

const toPayment =
  (ruleId: string, find: (id: string) => Row, paidBack?: Map<string, PaidBack>) =>
  (e: TimelineEntry): Payment => {
    const type = typeOf(find(e.categoryId));
    return {
      ruleId,
      name: e.name,
      type,
      seq: e.seq,
      date: e.date,
      amount: String(e.amount),
      total: String(totalOf(type, e.amount, e.charges)),
      charges: e.charges ?? [],
      accountId: e.accountId,
      toAccountId: type === 'transfer' ? e.categoryId : null,
      categoryId: type === 'transfer' ? null : e.categoryId,
      status: e.status,
      recordId: (e.status === 'posted' && e.transactionId) || null,
      paidBack: paidBack?.get(e.transactionId ?? '') ?? null,
      skipReason: e.skipReason ?? null,
    };
  };

export async function readRules(tx: Tx, accounts: Row[]) {
  const date = await today(tx);
  const byId = new Map(accounts.map((row) => [row.id, row]));
  const stored = await loadRules(tx);
  const rules = stored.map((s) =>
    summarize(
      s,
      date,
      toPayment(s.id, (id) => byId.get(id)!),
    ),
  );
  const upcoming = stored
    .flatMap((s) =>
      timeline(s.rule, addDays(date, DAYS_AHEAD))
        .filter((e) => e.status === 'pending' && e.date <= addDays(date, DAYS_AHEAD))
        .map(toPayment(s.id, (id) => byId.get(id)!)),
    )
    .sort(byDate);
  const last = '9999';
  return {
    rules: rules.sort((a, b) =>
      byDate({ date: a.next?.date ?? last }, { date: b.next?.date ?? last }),
    ),
    upcoming,
    upcomingTotal: String(
      upcoming
        .filter((p) => p.type === 'expense')
        .reduce((total, p) => total + BigInt(p.total), 0n),
    ),
  };
}

export async function readRule(tx: Tx, id: string): Promise<RuleDetail> {
  const [stored] = await loadRules(tx, id);
  if (!stored) throw new AppError('not-found');
  const date = await today(tx);
  const { rule } = stored;
  const months = rule.versions.at(-1)!.unit === 'year' ? 13 : 4;
  const entries = timeline(rule, addMonths(date, months));
  const find = await load(tx, [
    ...new Set([...rule.versions, ...entries].map((entry) => entry.categoryId)),
  ]);
  const ids = entries.flatMap((e) => e.transactionId ?? []);
  const payment = toPayment(id, find, await paidBackFor(tx, ids));
  return { ...summarize(stored, date, payment), payments: entries.map(payment) };
}
