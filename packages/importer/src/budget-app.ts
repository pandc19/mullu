import type { LocalDate, Posting, Rule, Unit } from '@mullu/core';
import {
  addDays,
  adjustment,
  balances,
  createRule,
  daysBetween,
  dueDate,
  edit,
  expense,
  income,
  localDate,
  markPosted,
  minorFromNumber,
  occurrenceAt,
  parts,
  skip,
  stop,
  transfer,
} from '@mullu/core';
import { z } from 'zod';
import type { Row, Sheets } from './workbook.ts';

/*
 * Turns a Budget app export into a plan: accounts, transactions and recurring rules.
 * Nothing is saved here. The format and its traps are described in docs/reference/budget-app-export.md.
 */

export const SOURCE = 'budget-app';

export interface PlanAccount {
  ref: string;
  class: 'asset' | 'liability' | 'expense' | 'income' | 'equity';
  kind: 'bank' | 'card' | 'category' | 'system';
  name: string;
  currency: string;
  parentRef?: string;
  systemKey?: string;
  card?: { creditLimit: bigint; statementDay: number | null; dueDay: number | null };
}

export interface PlanTransaction {
  /** Ids in the old app. A transfer has several rows there and is one transaction here. */
  externalIds: string[];
  type: 'expense' | 'income' | 'transfer' | 'opening' | 'adjustment';
  localDate: LocalDate;
  occurredAt: Date;
  description: string;
  note: string | null;
  tags: string[];
  /** `accountId` holds a PlanAccount ref. */
  postings: Posting[];
}

export interface PlanRule {
  /** `transactionId` in its occurrences holds an external id. */
  rule: Rule;
  /** The export did not name it, so the user should confirm. */
  nameIsGuess: boolean;
}

export interface Plan {
  exportId: string;
  exportedOn: LocalDate;
  timeZone: string;
  baseCurrency: string;
  accounts: PlanAccount[];
  transactions: PlanTransaction[];
  rules: PlanRule[];
  /** Must be solved before saving. */
  problems: string[];
  /** Worth reading, but not blocking. */
  notes: string[];
}

const text = z
  .string()
  .nullish()
  .transform((v) => v?.trim().replace(/\s+/g, ' ') || null);
const required = z.string().min(1);
const amount = z.number().transform((v) => minorFromNumber(v));
const instant = z.string().transform((v, ctx) => {
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue(`Not a date: ${v}`);
    return z.NEVER;
  }
  return date;
});
const flags = { status: z.literal(0), has_been_debited: z.literal(true), ignore: z.literal(false) };

const shapes = {
  Accounts: z.object({
    source_uid: required,
    name: text.pipe(required),
    currency: required,
    account_type: z.union([z.literal(0), z.literal(1)]),
    credit_limit: amount,
    liability: amount,
    statement_day: z.number(),
    bill_day: z.number(),
    start_date_utc: instant,
  }),
  Categories: z.object({ source_uid: required, name: text.pipe(required), is_income: z.boolean() }),
  Subcategories: z.object({
    source_uid: required,
    category_id: required,
    name: text.pipe(required),
  }),
  Records: z.object({
    source_uid: required,
    category_id: required,
    subcategory_id: z.string().nullish(),
    /** Empty in records made before the old app had accounts, or without choosing one. */
    account_id: required.nullable(),
    occurred_at_utc: instant,
    original_currency: required,
    original_amount: amount,
    is_income: z.boolean(),
    note: text,
    booking_id: z.string().nullish(),
    ...flags,
  }),
  AccountTransactions: z.object({
    source_uid: required,
    entry_type: z.enum(['transfer', 'fee', 'balance_adjustment']),
    counterpart_entry_id: z.string().nullish(),
    account_id: required,
    counterpart_account_id: z.string().nullish(),
    occurred_at_utc: instant,
    is_income: z.boolean(),
    original_currency: required,
    original_amount: amount,
    note: text,
    ...flags,
  }),
  SubscriptionModels: z.object({
    source_uid: required,
    ledger_id: required,
    account_id: required,
    name: text.pipe(required),
    note: text,
    currency: required,
    amount,
    Cycle: z.enum(['Weekly', 'Monthly', 'Yearly']),
    payment_date_utc: instant,
    end_date_utc: instant.nullish(),
  }),
  SubscriptionRecords: z.object({
    source_uid: required,
    subscription_id: required,
    currency: required,
    amount,
    account_id: required,
    occurred_at_utc: instant,
    has_been_debited: z.literal(true),
  }),
  RecordLabels: z.object({ record_id: required, label: text.pipe(required) }),
};

const OPENING = 'system:opening';
const ADJUSTMENT = 'system:adjustment';
const NO_ACCOUNT = 'system:no-account';
const FEES = 'mullu:transfer-fees';
const REVIEW_OUT = 'mullu:review-out';
const REVIEW_IN = 'mullu:review-in';

export function planBudgetImport(sheets: Sheets): Plan {
  const problems: string[] = [];
  const notes: string[] = [];

  const read = <K extends keyof typeof shapes>(name: K): z.output<(typeof shapes)[K]>[] => {
    const rows = sheets[name];
    if (!rows) {
      problems.push(`Sheet ${name} is missing`);
      return [];
    }
    return rows.flatMap((row: Row, i) => {
      const parsed = shapes[name].safeParse(row);
      if (parsed.success) return [parsed.data as z.output<(typeof shapes)[K]>];
      const detail = parsed.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
      problems.push(`${name} row ${i + 2}: ${detail}`);
      return [];
    });
  };

  const manifest = new Map((sheets['_Manifest'] ?? []).map((r) => [String(r['key']), r['value']]));
  if (
    manifest.get('format_id') !== 'com.budget.portable-xlsx' ||
    Number(manifest.get('schema_version')) !== 7
  ) {
    throw new Error('This is not a Budget app export in a version Mullu understands (schema 7)');
  }
  const timeZone = String(manifest.get('timezone'));
  const baseCurrency = String(manifest.get('base_currency'));
  const exportedOn = localDate(new Date(String(manifest.get('exported_at_utc'))), timeZone);
  const day = (date: Date) => localDate(date, timeZone);
  for (const [key, sheet] of [
    ['records_count', 'Records'],
    ['account_transactions_count', 'AccountTransactions'],
    ['accounts_count', 'Accounts'],
    ['subscription_records_count', 'SubscriptionRecords'],
    ['subscription_models_count', 'SubscriptionModels'],
  ] as const) {
    const found = sheets[sheet]?.length ?? 0;
    if (found !== Number(manifest.get(key)))
      problems.push(`${sheet}: expected ${String(manifest.get(key))} rows, found ${found}`);
  }
  for (const sheet of ['Savings', 'SavingRecords', 'Loans', 'LoanRecords']) {
    if (sheets[sheet]?.length)
      problems.push(`${sheet} has data, which the importer does not support yet`);
  }
  if (sheets['Attachments']?.length)
    notes.push(`${sheets['Attachments'].length} attachments are not imported`);
  if ((sheets['Ledgers']?.length ?? 0) > 1)
    problems.push('More than one ledger is not supported yet');

  // Accounts and categories -------------------------------------------------
  const accounts = new Map<string, PlanAccount>();
  const add = (account: PlanAccount) => {
    if (accounts.has(account.ref)) problems.push(`Repeated id for ${account.name}`);
    accounts.set(account.ref, account);
  };
  const system = (
    ref: string,
    cls: PlanAccount['class'],
    name: string,
    currency = baseCurrency,
  ) => {
    if (!accounts.has(ref)) {
      add(
        cls === 'equity'
          ? {
              ref,
              class: cls,
              kind: 'system',
              name,
              currency,
              systemKey: ref.slice('system:'.length),
            }
          : { ref, class: cls, kind: 'category', name, currency },
      );
    }
    return ref;
  };
  const transactions: PlanTransaction[] = [];

  for (const a of read('Accounts')) {
    const card = a.account_type === 0;
    add({
      ref: a.source_uid,
      class: card ? 'liability' : 'asset',
      kind: card ? 'card' : 'bank',
      name: a.name,
      currency: a.currency,
      ...(card
        ? {
            card: {
              creditLimit: a.credit_limit,
              statementDay: a.statement_day || null,
              dueDay: a.bill_day || null,
            },
          }
        : {}),
    });
    if (a.currency !== baseCurrency)
      problems.push(`${a.name} uses ${a.currency}; only ${baseCurrency} is supported`);
    // For ordinary accounts the export stores the opening balance in "credit_limit".
    const opening = card ? -a.liability : a.credit_limit;
    if (opening !== 0n) {
      transactions.push({
        externalIds: [`opening:${a.source_uid}`],
        type: 'opening',
        localDate: day(a.start_date_utc),
        occurredAt: a.start_date_utc,
        description: `Opening balance: ${a.name}`,
        note: null,
        tags: [],
        postings: adjustment(a.source_uid, system(OPENING, 'equity', 'Opening balances'), opening),
      });
    }
  }
  for (const c of read('Categories')) {
    add({
      ref: c.source_uid,
      class: c.is_income ? 'income' : 'expense',
      kind: 'category',
      name: c.name,
      currency: baseCurrency,
    });
  }
  for (const s of read('Subcategories')) {
    const parent = accounts.get(s.category_id);
    if (!parent) {
      problems.push(`Subcategory ${s.name} has no category`);
      continue;
    }
    add({
      ref: s.source_uid,
      class: parent.class,
      kind: 'category',
      name: s.name,
      currency: baseCurrency,
      parentRef: parent.ref,
    });
  }

  const usable = (accountId: string, currency: string, what: string): boolean => {
    const account = accounts.get(accountId);
    if (!account) problems.push(`${what} uses an unknown account`);
    else if (account.currency !== currency)
      problems.push(`${what} is in ${currency}, but ${account.name} is in ${account.currency}`);
    return account?.currency === currency;
  };

  const tags = new Map<string, string[]>();
  for (const l of read('RecordLabels'))
    tags.set(l.record_id, [...(tags.get(l.record_id) ?? []), l.label]);

  // Income and expenses -----------------------------------------------------
  type RecordRow = z.output<typeof shapes.Records> & { account_id: string };
  const series = new Map<string, RecordRow[]>();
  const categoryOf = (r: RecordRow) =>
    r.subcategory_id && accounts.has(r.subcategory_id) ? r.subcategory_id : r.category_id;
  const labelOf = (r: RecordRow) =>
    r.note ?? tags.get(r.source_uid)?.[0] ?? accounts.get(categoryOf(r))?.name ?? 'No description';

  // They count in the history and in each month, but no balance changes, as in the old app.
  const withoutAccount: LocalDate[] = [];
  const looseSeries = new Set<string>();
  for (const row of read('Records')) {
    const r: RecordRow = {
      ...row,
      account_id: row.account_id ?? system(NO_ACCOUNT, 'equity', 'No account'),
    };
    const what = `Record of ${day(r.occurred_at_utc)}`;
    if (!usable(r.account_id, r.original_currency, what)) continue;
    if (!accounts.has(r.category_id)) {
      problems.push(`${what} uses an unknown category`);
      continue;
    }
    if (row.account_id === null) {
      withoutAccount.push(day(r.occurred_at_utc));
      // A recurring payment needs an account to be paid from.
      if (r.booking_id) looseSeries.add(r.booking_id);
    } else if (r.booking_id) {
      series.set(r.booking_id, [...(series.get(r.booking_id) ?? []), r]);
    }
    if (r.original_amount === 0n) {
      if (!r.booking_id || row.account_id === null)
        notes.push(`${what} "${labelOf(r)}" is zero and was left out`);
      continue;
    }
    // A negative amount is a correction, such as a card rounding a cent in your favour.
    const size = r.original_amount < 0n ? -r.original_amount : r.original_amount;
    const received = r.is_income === r.original_amount > 0n;
    if (r.original_amount < 0n) {
      if (r.booking_id) {
        problems.push(`${what} is recurring and has a negative amount`);
        continue;
      }
      notes.push(`${what} "${labelOf(r)}" is negative and was imported as a correction`);
    }
    transactions.push({
      externalIds: [r.source_uid],
      type: r.is_income ? 'income' : 'expense',
      localDate: day(r.occurred_at_utc),
      occurredAt: r.occurred_at_utc,
      description: labelOf(r),
      note: r.note,
      tags: tags.get(r.source_uid) ?? [],
      postings: received
        ? income(r.account_id, categoryOf(r), size)
        : expense(r.account_id, [{ accountId: categoryOf(r), amount: size }]),
    });
  }

  if (withoutAccount.length) {
    withoutAccount.sort();
    notes.push(
      `${withoutAccount.length} records from ${withoutAccount[0]!} to ${withoutAccount.at(-1)!} have no account. They count in each month, but not in any balance`,
    );
  }
  if (looseSeries.size)
    notes.push(
      `${looseSeries.size} recurring series have records without an account, which were imported as separate records`,
    );

  // Transfers, fees and adjustments -----------------------------------------
  const entries = read('AccountTransactions');
  const byId = new Map(entries.map((e) => [e.source_uid, e]));
  const feeKey = (e: (typeof entries)[number]) =>
    [e.occurred_at_utc.getTime(), e.account_id, e.counterpart_account_id ?? 'outside'].join('|');
  const fees = new Map<string, typeof entries>();
  for (const e of entries)
    if (e.entry_type === 'fee') fees.set(feeKey(e), [...(fees.get(feeKey(e)) ?? []), e]);
  const moves = entries.filter((e) => e.entry_type === 'transfer');
  const sharedKeys = new Map<string, number>();
  for (const e of moves)
    if (!e.is_income) sharedKeys.set(feeKey(e), (sharedKeys.get(feeKey(e)) ?? 0) + 1);
  const usedFees = new Set<string>();

  for (const e of entries) {
    const what = `Movement of ${day(e.occurred_at_utc)}`;
    if (!usable(e.account_id, e.original_currency, what)) continue;
    if (e.original_amount <= 0n) {
      problems.push(`${what} has no positive amount`);
      continue;
    }
    const common = {
      localDate: day(e.occurred_at_utc),
      occurredAt: e.occurred_at_utc,
      note: e.note,
    };

    if (e.entry_type === 'balance_adjustment') {
      transactions.push({
        ...common,
        externalIds: [e.source_uid],
        type: 'adjustment',
        description: 'Balance adjustment',
        tags: tags.get(e.source_uid) ?? [],
        postings: adjustment(
          e.account_id,
          system(ADJUSTMENT, 'equity', 'Balance adjustments'),
          e.is_income ? e.original_amount : -e.original_amount,
        ),
      });
    } else if (e.entry_type === 'transfer') {
      const other = e.counterpart_entry_id ? byId.get(e.counterpart_entry_id) : undefined;
      if (e.counterpart_entry_id) {
        if (
          !other ||
          other.counterpart_entry_id !== e.source_uid ||
          other.is_income === e.is_income ||
          other.original_amount !== e.original_amount ||
          other.account_id !== e.counterpart_account_id
        ) {
          problems.push(`${what}: the two sides of a transfer do not match`);
          continue;
        }
        if (e.is_income) continue; // written from the paying side
      }
      const matches =
        e.is_income || sharedKeys.get(feeKey(e)) !== 1 ? [] : (fees.get(feeKey(e)) ?? []);
      const fee = matches.length === 1 && !matches[0]!.is_income ? matches[0]! : undefined;
      if (fee) usedFees.add(fee.source_uid);
      const feePart = fee && {
        categoryId: system(FEES, 'expense', 'Transfer fees'),
        amount: fee.original_amount,
      };
      const externalIds = [
        e.source_uid,
        ...(other ? [other.source_uid] : []),
        ...(fee ? [fee.source_uid] : []),
      ];
      const from = accounts.get(e.account_id)!;
      if (other) {
        const to = accounts.get(other.account_id)!;
        transactions.push({
          ...common,
          externalIds,
          type: 'transfer',
          tags: externalIds.flatMap((x) => tags.get(x) ?? []),
          description:
            to.class === 'liability' ? `Payment to ${to.name}` : `${from.name} to ${to.name}`,
          postings: transfer(e.account_id, other.account_id, e.original_amount, feePart),
        });
      } else {
        transactions.push({
          ...common,
          externalIds,
          type: e.is_income ? 'income' : 'expense',
          tags: tags.get(e.source_uid) ?? [],
          description: e.note ?? (e.is_income ? 'Received from outside' : 'Sent outside'),
          postings: e.is_income
            ? income(e.account_id, system(REVIEW_IN, 'income', 'To review'), e.original_amount)
            : expense(e.account_id, [
                {
                  accountId: system(REVIEW_OUT, 'expense', 'To review'),
                  amount: e.original_amount,
                },
                ...(feePart ? [{ accountId: feePart.categoryId, amount: feePart.amount }] : []),
              ]),
        });
      }
    }
  }
  for (const fee of entries) {
    if (fee.entry_type !== 'fee' || usedFees.has(fee.source_uid)) continue;
    if (fee.is_income) {
      problems.push(`Fee of ${day(fee.occurred_at_utc)} is marked as income`);
      continue;
    }
    notes.push(
      `Fee of ${day(fee.occurred_at_utc)} could not be matched to one transfer and was imported on its own`,
    );
    transactions.push({
      externalIds: [fee.source_uid],
      type: 'expense',
      localDate: day(fee.occurred_at_utc),
      occurredAt: fee.occurred_at_utc,
      description: 'Transfer fee',
      note: fee.note,
      tags: [],
      postings: expense(fee.account_id, [
        { accountId: system(FEES, 'expense', 'Transfer fees'), amount: fee.original_amount },
      ]),
    });
  }

  // Recurring payments ------------------------------------------------------
  const rules: PlanRule[] = [];
  const models = read('SubscriptionModels');
  const charges = read('SubscriptionRecords');
  const modelIds = new Set(models.map((m) => m.source_uid));
  for (const m of models) {
    const categoryId = `subscription:${m.ledger_id}`;
    if (!accounts.has(categoryId)) system(categoryId, 'expense', 'Subscription');
    const name = m.note ? `${m.name} (${m.note})` : m.name;
    const payments: Payment[] = [];
    for (const c of charges.filter((x) => x.subscription_id === m.source_uid)) {
      const what = `Subscription ${name} of ${day(c.occurred_at_utc)}`;
      if (!usable(c.account_id, c.currency, what)) continue;
      if (c.amount <= 0n) {
        problems.push(`${what} has no positive amount`);
        continue;
      }
      const date = day(c.occurred_at_utc);
      transactions.push({
        externalIds: [c.source_uid],
        type: 'expense',
        localDate: date,
        occurredAt: c.occurred_at_utc,
        description: name,
        note: m.note,
        tags: tags.get(c.source_uid) ?? [],
        postings: expense(c.account_id, [{ accountId: categoryId, amount: c.amount }]),
      });
      payments.push({
        id: c.source_uid,
        date,
        amount: c.amount,
        accountId: c.account_id,
        categoryId,
      });
    }
    if (!usable(m.account_id, m.currency, `Subscription ${name}`)) continue;
    rules.push({
      nameIsGuess: false,
      rule: buildRule({
        id: m.source_uid,
        name,
        unit: ({ Weekly: 'week', Monthly: 'month', Yearly: 'year' } as const)[m.Cycle],
        firstDate: firstDue(day(m.payment_date_utc), payments),
        payments,
        exportedOn,
        notes,
        current: { amount: m.amount, accountId: m.account_id, categoryId },
        endedOn: m.end_date_utc ? day(m.end_date_utc) : null,
      }),
    });
  }
  for (const c of charges) {
    if (!modelIds.has(c.subscription_id))
      problems.push(`Subscription charge of ${day(c.occurred_at_utc)} has no subscription`);
  }

  for (const [id, records] of series) {
    records.sort((a, b) => a.occurred_at_utc.getTime() - b.occurred_at_utc.getTime());
    const payments = records.map((r): Payment => ({
      id: r.source_uid,
      date: day(r.occurred_at_utc),
      amount: r.original_amount,
      accountId: r.account_id,
      categoryId: categoryOf(r),
      note: r.note,
    }));
    const paid = records.filter((r) => r.original_amount > 0n);
    const last = paid.at(-1);
    if (!last) {
      notes.push('A recurring series with only zero amounts was left out');
      continue;
    }
    // Records with money only: zero ones carry a remark such as "covered by credit", not a name.
    const note = mostCommon(paid.map((r) => r.note).filter((n) => n !== null));
    const name =
      note ??
      mostCommon(paid.flatMap((r) => tags.get(r.source_uid) ?? [])) ??
      accounts.get(categoryOf(last))!.name;
    if (records.some((r) => r.is_income)) {
      notes.push(`Recurring income "${name}" was imported as separate records`);
      continue;
    }
    const gaps = payments
      .slice(1)
      .map((p, i) => daysBetween(payments[i]!.date, p.date))
      .sort((a, b) => a - b);
    const typical = gaps[Math.floor(gaps.length / 2)];
    if (typical === undefined || typical < 25 || typical > 36) {
      notes.push(`"${name}" does not look monthly, so no recurring payment was created for it`);
      continue;
    }
    const wantedDay = mostCommon(payments.map((p) => parts(p.date).day))!;
    const first = parts(payments[0]!.date);
    const firstDate = nearestDay(payments[0]!.date, first.year, first.month, wantedDay);
    const ended = daysBetween(payments.at(-1)!.date, exportedOn) > 45;
    rules.push({
      nameIsGuess: note === null,
      rule: buildRule({
        id: `series:${id}`,
        name,
        unit: 'month',
        firstDate,
        payments,
        exportedOn,
        notes,
        current: null,
        endedOn: ended ? payments.at(-1)!.date : null,
      }),
    });
  }

  return {
    exportId: String(manifest.get('export_id')),
    exportedOn,
    timeZone,
    baseCurrency,
    accounts: [...accounts.values()],
    transactions,
    rules,
    problems,
    notes,
  };
}

interface Payment {
  id: string;
  date: LocalDate;
  amount: bigint;
  accountId: string;
  categoryId: string;
  note?: string | null;
}

/** Rebuilds a rule and its history from the payments that were recorded. */
function buildRule(input: {
  id: string;
  name: string;
  unit: Unit;
  firstDate: LocalDate;
  payments: Payment[];
  current: Pick<Payment, 'amount' | 'accountId' | 'categoryId'> | null;
  endedOn: LocalDate | null;
  exportedOn: LocalDate;
  notes: string[];
}): Rule {
  const payments = [...input.payments].sort((a, b) => a.date.localeCompare(b.date));
  const start = payments.find((p) => p.amount > 0n) ?? input.current;
  if (!start) throw new Error(`No amount known for ${input.name}`);
  let rule = createRule({
    id: input.id,
    name: input.name,
    unit: input.unit,
    firstDate: input.firstDate,
    amount: start.amount,
    accountId: start.accountId,
    categoryId: start.categoryId,
  });
  let last = -1;
  for (const p of payments) {
    const seq = nearestSeq(rule, p.date);
    if (seq <= last) {
      input.notes.push(
        `"${input.name}" has two payments for the same period (${p.date}); the second is not linked`,
      );
      continue;
    }
    if (p.amount === 0n) {
      rule = skip(rule, seq, p.note ?? 'Zero in the old app').rule;
    } else {
      const { amount, accountId, categoryId } = occurrenceAt(rule, seq);
      const change = {
        ...(p.amount !== amount ? { amount: p.amount } : {}),
        ...(p.accountId !== accountId ? { accountId: p.accountId } : {}),
        ...(p.categoryId !== categoryId ? { categoryId: p.categoryId } : {}),
      };
      if (Object.keys(change).length) rule = edit(rule, seq, 'future', change).rule;
      if (p.date !== dueDate(rule, seq)) rule = edit(rule, seq, 'one', { dueDate: p.date }).rule;
      rule = markPosted(rule, seq, p.id);
    }
    last = seq;
  }
  // Periods that should have a payment but don't stay visible, so they can be restored.
  let next = last + 1;
  const activeUntil = input.endedOn ?? input.exportedOn;
  // A payment due in the last days may simply not be recorded yet.
  for (; dueDate(rule, next) <= addDays(activeUntil, -7); next++);
  for (let seq = 0; seq < next; seq++) {
    if (!rule.occurrences.some((o) => o.seq === seq && o.status !== 'pending')) {
      rule = skip(rule, seq, 'No record in the old app').rule;
    }
  }
  const { current } = input;
  if (current && payments.length) {
    const now = occurrenceAt(rule, next);
    if (now.amount !== current.amount || now.accountId !== current.accountId)
      rule = edit(rule, next, 'future', current).rule;
  }
  return input.endedOn ? stop(rule, next) : rule;
}

/** The app sometimes lists a first bill later than the first charge it recorded. */
function firstDue(listed: LocalDate, payments: Payment[]): LocalDate {
  const earliest = payments.map((p) => p.date).sort()[0];
  if (!earliest || daysBetween(earliest, listed) < 15) return listed;
  const { year, month } = parts(earliest);
  return nearestDay(earliest, year, month, parts(listed).day);
}

function nearestSeq(rule: Rule, date: LocalDate): number {
  let seq = 0;
  while (dueDate(rule, seq) < date) seq++;
  if (seq === 0) return 0;
  return daysBetween(dueDate(rule, seq - 1), date) <= daysBetween(date, dueDate(rule, seq))
    ? seq - 1
    : seq;
}

function nearestDay(date: LocalDate, year: number, month: number, wanted: number): LocalDate {
  const options = [-1, 0, 1].map((offset) => {
    const index = year * 12 + month - 1 + offset;
    const [y, m] = [Math.floor(index / 12), (index % 12) + 1];
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(wanted, last)).padStart(2, '0')}`;
  });
  return options.sort(
    (a, b) => Math.abs(daysBetween(a, date)) - Math.abs(daysBetween(b, date)),
  )[0]!;
}

function mostCommon<T>(values: T[]): T | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Closing balance of each asset and liability account in the plan. */
export function planBalances(plan: Plan): { ref: string; name: string; balance: bigint }[] {
  const totals = balances(plan.transactions);
  return plan.accounts
    .filter((a) => a.class === 'asset' || a.class === 'liability')
    .map((a) => ({ ref: a.ref, name: a.name, balance: totals.get(a.ref) ?? 0n }));
}
