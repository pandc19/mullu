import type { Charge } from './charges.ts';
import { sameCharges } from './charges.ts';
import type { LocalDate } from './dates.ts';
import { addDays, addMonths, daysBetween, monthsBetween, parts } from './dates.ts';
import type { Minor } from './money.ts';

/*
 * Recurring payments (ADR-0007).
 *
 * An occurrence is identified by `seq`, its position in the series, not by its date.
 * Moving a rule to another day therefore never detaches skipped months or one-off changes.
 *
 * Every function returns a new rule. None of them touches the ledger: when past
 * transactions must change, the change is returned so it can be shown before it is applied.
 */

export type Unit = 'week' | 'month' | 'year';

export interface Terms {
  amount: Minor;
  accountId: string;
  categoryId: string;
  /** What comes with each payment, on top of its amount. Expenses only. */
  charges?: Charge[];
}

/** Schedule and terms from one occurrence onwards. A price change adds a version. */
export interface Version extends Terms {
  fromSeq: number;
  unit: Unit;
  every: number;
  /** Due date of `fromSeq`. */
  anchor: LocalDate;
  /** Wanted day of the month, kept so that the 31st survives February. */
  day: number;
}

export interface Occurrence {
  seq: number;
  status: 'pending' | 'posted' | 'skipped';
  /** Changes that apply to this occurrence only. */
  overrides?: Partial<Terms> & { date?: LocalDate };
  skipReason?: string;
  transactionId?: string;
  reconciled?: boolean;
}

export interface Rule {
  id: string;
  name: string;
  versions: Version[];
  /** Stopped periods. `toSeq: null` means stopped until resumed. */
  pauses: { fromSeq: number; toSeq: number | null }[];
  /** Only occurrences that differ from plain pending. */
  occurrences: Occurrence[];
  /** Total number of payments, for installments. */
  count?: number;
}

export interface TimelineEntry extends Terms {
  seq: number;
  name: string;
  dueDate: LocalDate;
  date: LocalDate;
  status: Occurrence['status'];
  skipReason?: string;
  transactionId?: string;
}

export type Scope = 'one' | 'future' | 'all';

export interface Change extends Partial<Terms> {
  /** New due date of the occurrence being edited. */
  dueDate?: LocalDate;
  repeat?: { unit: Unit; every: number };
}

export interface TransactionUpdate extends Partial<Terms> {
  seq: number;
  transactionId: string;
  date?: LocalDate;
}

export interface EditResult {
  rule: Rule;
  /** Past records that change with this edit. */
  transactionUpdates: TransactionUpdate[];
  /** Reconciled records left as they were. */
  protectedSeqs: number[];
  /** Skips and one-off changes that no longer have a matching occurrence. */
  clearedSeqs: number[];
}

export type RecurrenceErrorCode =
  | 'bad-count'
  | 'already-recorded'
  | 'skipped'
  | 'not-stopped'
  | 'still-active'
  | 'bad-amount'
  | 'repeat-scope'
  | 'no-payment'
  | 'date-too-early'
  | 'bad-repeat';

/** The interface shows its own text for `code`, in the user's language. The message is for logs. */
export class RecurrenceError extends Error {
  readonly code: RecurrenceErrorCode;
  constructor(code: RecurrenceErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function createRule(
  input: {
    id: string;
    name: string;
    firstDate: LocalDate;
    unit: Unit;
    every?: number;
    count?: number;
  } & Terms,
): Rule {
  const every = input.every ?? 1;
  checkRepeat({ unit: input.unit, every });
  if (input.count !== undefined && (!Number.isInteger(input.count) || input.count < 1)) {
    throw new RecurrenceError('bad-count', 'The number of payments must be at least 1');
  }
  return {
    id: input.id,
    name: input.name,
    versions: [
      {
        fromSeq: 0,
        unit: input.unit,
        every,
        anchor: input.firstDate,
        day: parts(input.firstDate).day,
        amount: input.amount,
        accountId: input.accountId,
        categoryId: input.categoryId,
        ...(input.charges?.length ? { charges: input.charges } : {}),
      },
    ],
    pauses: [],
    occurrences: [],
    ...(input.count === undefined ? {} : { count: input.count }),
  };
}

export function dueDate(rule: Rule, seq: number): LocalDate {
  return versionDate(versionAt(rule, seq), seq);
}

/** Everything that happened, was skipped, or is coming, up to a date. */
export function timeline(rule: Rule, until: LocalDate): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  for (let seq = 0; rule.count === undefined || seq < rule.count; seq++) {
    if (dueDate(rule, seq) > until) break;
    // A posted record is always shown, even inside a stopped period.
    if (isPaused(rule, seq) && find(rule, seq)?.status !== 'posted') continue;
    entries.push(occurrenceAt(rule, seq));
  }
  return entries;
}

export function occurrenceAt(rule: Rule, seq: number): TimelineEntry {
  checkSeq(rule, seq);
  const { amount, accountId, categoryId, charges } = versionAt(rule, seq);
  const stored = find(rule, seq);
  const { date, ...terms } = stored?.overrides ?? {};
  const due = dueDate(rule, seq);
  return {
    amount,
    accountId,
    categoryId,
    ...(charges?.length ? { charges } : {}),
    ...terms,
    seq,
    name: rule.name,
    dueDate: due,
    date: date ?? due,
    status: stored?.status ?? 'pending',
    ...(stored?.skipReason === undefined ? {} : { skipReason: stored.skipReason }),
    ...(stored?.transactionId === undefined ? {} : { transactionId: stored.transactionId }),
  };
}

/** Links an occurrence to the transaction that records it. */
export function markPosted(rule: Rule, seq: number, transactionId: string): Rule {
  const entry = occurrenceAt(rule, seq);
  if (entry.status === 'posted')
    throw new RecurrenceError('already-recorded', 'This payment is already recorded');
  if (entry.status === 'skipped')
    throw new RecurrenceError('skipped', 'Restore this payment before recording it');
  return store(rule, { ...base(rule, seq), status: 'posted', transactionId });
}

/** Removes one month. It stays visible as skipped and can be restored. */
export function skip(
  rule: Rule,
  seq: number,
  reason?: string,
): { rule: Rule; voidTransactionId?: string } {
  const current = base(rule, seq);
  if (current.status === 'skipped') return { rule };
  return {
    rule: store(rule, { ...current, status: 'skipped', ...(reason ? { skipReason: reason } : {}) }),
    ...(current.transactionId ? { voidTransactionId: current.transactionId } : {}),
  };
}

/** Undoes a skip. A record that existed before comes back as it was. */
export function restore(rule: Rule, seq: number): { rule: Rule; unvoidTransactionId?: string } {
  const current = base(rule, seq);
  if (current.status !== 'skipped') return { rule };
  const rest = { ...current };
  delete rest.skipReason;
  return {
    rule: store(rule, { ...rest, status: rest.transactionId ? 'posted' : 'pending' }),
    ...(rest.transactionId ? { unvoidTransactionId: rest.transactionId } : {}),
  };
}

/** Stops the rule from an occurrence onwards. History is untouched. */
export function stop(rule: Rule, fromSeq: number): Rule {
  checkSeq(rule, fromSeq);
  if (isPaused(rule, fromSeq)) return rule;
  const pauses = rule.pauses.filter((p) => p.fromSeq < fromSeq);
  return { ...rule, pauses: [...pauses, { fromSeq, toSeq: null }] };
}

/** Starts again from an occurrence. The stopped months are not charged. */
export function resume(rule: Rule, fromSeq: number): Rule {
  const open = rule.pauses.find((p) => p.toSeq === null);
  if (!open) throw new RecurrenceError('not-stopped', 'This payment is not stopped');
  if (fromSeq < open.fromSeq)
    throw new RecurrenceError('still-active', 'It was still active on that date');
  const others = rule.pauses.filter((p) => p !== open);
  return {
    ...rule,
    pauses: fromSeq === open.fromSeq ? others : [...others, { ...open, toSeq: fromSeq - 1 }],
  };
}

/**
 * Changes one occurrence, this and future ones, or all of them. Nothing is applied to past
 * records here: `transactionUpdates` says what would change, for the preview.
 */
export function edit(
  rule: Rule,
  seq: number,
  scope: Scope,
  change: Change,
  options: { includeReconciled?: boolean } = {},
): EditResult {
  checkSeq(rule, seq);
  if (change.amount !== undefined && change.amount <= 0n) {
    throw new RecurrenceError('bad-amount', 'The amount must be greater than zero');
  }
  const { dueDate: newDue, repeat, ...terms } = change;
  if (newDue) parts(newDue);
  if (repeat) checkRepeat(repeat);
  if (repeat && scope !== 'future') {
    throw new RecurrenceError(
      'repeat-scope',
      'How often it repeats can only change for this and future payments',
    );
  }

  let next: Rule;
  let clearedSeqs: number[] = [];
  if (scope === 'one') {
    const current = base(rule, seq);
    next = store(rule, {
      ...current,
      overrides: { ...current.overrides, ...terms, ...(newDue ? { date: newDue } : {}) },
    });
  } else {
    const from = scope === 'all' ? 0 : seq;
    let versions = splitAt(rule, from);
    if (repeat) {
      const first = versions.find((v) => v.fromSeq === from)!;
      const anchor = newDue ?? first.anchor;
      versions = [
        ...versions.filter((v) => v.fromSeq < from),
        { ...first, ...terms, ...repeat, anchor, day: newDue ? parts(newDue).day : first.day },
      ];
      clearedSeqs = rule.occurrences
        .filter((o) => o.seq > seq && o.status !== 'posted')
        .map((o) => o.seq);
    } else {
      const oldDue = dueDate(rule, seq);
      versions = versions.map((v) =>
        v.fromSeq < from ? v : { ...(newDue ? shift(v, oldDue, newDue) : v), ...terms },
      );
    }
    next = {
      ...rule,
      versions,
      occurrences: rule.occurrences
        .filter((o) => !clearedSeqs.includes(o.seq))
        // The edited occurrence follows the new values, not its older one-off change.
        .map((o) => (o.seq === seq ? withoutOverrides(o, change) : o)),
    };
    checkOrder(next);
  }

  const transactionUpdates: TransactionUpdate[] = [];
  const protectedSeqs: number[] = [];
  const first = scope === 'all' ? 0 : seq;
  for (const o of rule.occurrences) {
    if (o.status !== 'posted' || !o.transactionId) continue;
    if (scope === 'one' ? o.seq !== seq : o.seq < first) continue;
    const before = occurrenceAt(rule, o.seq);
    const after = occurrenceAt(next, o.seq);
    const update: TransactionUpdate = { seq: o.seq, transactionId: o.transactionId };
    if (after.amount !== before.amount) update.amount = after.amount;
    if (after.accountId !== before.accountId) update.accountId = after.accountId;
    if (after.categoryId !== before.categoryId) update.categoryId = after.categoryId;
    if (!sameCharges(after.charges, before.charges)) update.charges = after.charges ?? [];
    if (after.date !== before.date) update.date = after.date;
    if (Object.keys(update).length === 2) continue;
    if (o.reconciled && !options.includeReconciled) protectedSeqs.push(o.seq);
    else transactionUpdates.push(update);
  }
  return { rule: next, transactionUpdates, protectedSeqs, clearedSeqs };
}

// ---------------------------------------------------------------------------

function versionAt(rule: Rule, seq: number): Version {
  const version = rule.versions.findLast((v) => v.fromSeq <= seq);
  if (!version) throw new RecurrenceError('no-payment', `No terms for payment ${seq}`);
  return version;
}

function versionDate(v: Version, seq: number): LocalDate {
  const steps = (seq - v.fromSeq) * v.every;
  if (v.unit === 'week') return addDays(v.anchor, 7 * steps);
  return addMonths(v.anchor, v.unit === 'year' ? 12 * steps : steps, v.day);
}

function splitAt(rule: Rule, seq: number): Version[] {
  if (rule.versions.some((v) => v.fromSeq === seq)) return rule.versions;
  const added = { ...versionAt(rule, seq), fromSeq: seq, anchor: dueDate(rule, seq) };
  return [...rule.versions, added].sort((a, b) => a.fromSeq - b.fromSeq);
}

function shift(v: Version, oldDue: LocalDate, newDue: LocalDate): Version {
  if (v.unit === 'week') return { ...v, anchor: addDays(v.anchor, daysBetween(oldDue, newDue)) };
  const day = parts(newDue).day;
  return { ...v, day, anchor: addMonths(v.anchor, monthsBetween(oldDue, newDue), day) };
}

function checkOrder(rule: Rule): void {
  for (const v of rule.versions) {
    if (v.fromSeq > 0 && dueDate(rule, v.fromSeq) <= dueDate(rule, v.fromSeq - 1)) {
      throw new RecurrenceError('date-too-early', 'That date is on or before the previous payment');
    }
  }
}

function checkRepeat({ every }: { unit: Unit; every: number }): void {
  if (!Number.isInteger(every) || every < 1)
    throw new RecurrenceError('bad-repeat', 'It must repeat every 1 or more');
}

function checkSeq(rule: Rule, seq: number): void {
  if (!Number.isInteger(seq) || seq < 0 || (rule.count !== undefined && seq >= rule.count)) {
    throw new RecurrenceError('no-payment', `There is no payment ${seq}`);
  }
}

const isPaused = (rule: Rule, seq: number) =>
  rule.pauses.some((p) => p.fromSeq <= seq && (p.toSeq === null || seq <= p.toSeq));

const find = (rule: Rule, seq: number) => rule.occurrences.find((o) => o.seq === seq);

function base(rule: Rule, seq: number): Occurrence {
  checkSeq(rule, seq);
  return find(rule, seq) ?? { seq, status: 'pending' };
}

function store(rule: Rule, occurrence: Occurrence): Rule {
  return {
    ...rule,
    occurrences: [...rule.occurrences.filter((o) => o.seq !== occurrence.seq), occurrence].sort(
      (a, b) => a.seq - b.seq,
    ),
  };
}

function withoutOverrides(o: Occurrence, change: Change): Occurrence {
  if (!o.overrides) return o;
  const overrides = { ...o.overrides };
  if (change.amount !== undefined) delete overrides.amount;
  if (change.accountId !== undefined) delete overrides.accountId;
  if (change.categoryId !== undefined) delete overrides.categoryId;
  if (change.charges !== undefined) delete overrides.charges;
  if (change.dueDate !== undefined) delete overrides.date;
  return { ...o, overrides };
}
