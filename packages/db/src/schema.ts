import type { Charge } from '@mullu/core';
import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/*
 * Balanced postings and row-level security live in the hand-written migration
 * (migrations/*_ledger_rules.sql), because Drizzle cannot express them.
 *
 * Foreign keys between tenant tables include workspace_id, so a row can never point to
 * another workspace.
 */

const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);
const workspaceId = () =>
  uuid('workspace_id')
    .notNull()
    .references((): AnyPgColumn => workspace.id, { onDelete: 'cascade' });
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('created_at').notNull().defaultNow();
const bytes = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const minor = (name: string) => bigint(name, { mode: 'bigint' });

export const accountClass = pgEnum('account_class', [
  'asset',
  'liability',
  'expense',
  'income',
  'equity',
]);
export const accountKind = pgEnum('account_kind', [
  'bank',
  'savings',
  'cash',
  'card',
  'investment',
  'loan',
  'receivable',
  'category',
  'system',
]);
export const transactionType = pgEnum('transaction_type', [
  'expense',
  'income',
  'transfer',
  'opening',
  'adjustment',
  // Made by the app for purchases in installments (ADR-0019). The first one is never shown.
  'deferral',
  'installment',
]);
export const transactionStatus = pgEnum('transaction_status', ['draft', 'posted', 'void']);
export const occurrenceStatus = pgEnum('occurrence_status', ['pending', 'posted', 'skipped']);
export const repeatUnit = pgEnum('repeat_unit', ['week', 'month', 'year']);

export const workspace = pgTable('workspace', {
  id: id(),
  name: text('name').notNull(),
  baseCurrency: text('base_currency').notNull(),
  timeZone: text('time_zone').notNull(),
  locale: text('locale').notNull().default('es'),
  createdAt: createdAt(),
});

export const member = pgTable(
  'member',
  {
    workspaceId: workspaceId(),
    userId: text('user_id').notNull(),
    role: text('role').notNull().default('owner'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] })],
);

/** Accounts and categories. Categories are the income and expense classes. */
export const account = pgTable(
  'account',
  {
    id: id(),
    workspaceId: workspaceId(),
    class: accountClass('class').notNull(),
    kind: accountKind('kind').notNull(),
    name: text('name').notNull(),
    parentId: uuid('parent_id'),
    currency: text('currency').notNull(),
    /** Marks accounts the app itself relies on, such as opening balances. */
    systemKey: text('system_key'),
    /** Set on starter categories until the user renames them, so they follow the language. */
    starterKey: text('starter_key'),
    /** Chosen by the user from the app's own sets. Without one, the kind decides. */
    icon: text('icon'),
    color: text('color'),
    /** Already chosen when a record is added. */
    isDefault: boolean('is_default').notNull().default(false),
    /** Whether the total adds it. Without an answer, all but investments do. */
    inTotal: boolean('in_total'),
    archivedAt: at('archived_at'),
    /** Gone for the user, who can restore it. Its records stay and keep its name. */
    deletedAt: at('deleted_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('account_one_default')
      .on(t.workspaceId)
      .where(sql`${t.isDefault}`),
    unique('account_id_workspace').on(t.id, t.workspaceId),
    unique('account_id_workspace_currency').on(t.id, t.workspaceId, t.currency),
    unique('account_system_key').on(t.workspaceId, t.systemKey, t.currency),
    foreignKey({ columns: [t.parentId, t.workspaceId], foreignColumns: [t.id, t.workspaceId] }),
    check('account_currency_code', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

/** A picture for an account, such as a bank's logo. Small JPEGs only, made by the app. */
export const accountImage = pgTable(
  'account_image',
  {
    /** New for every picture, so an address can be cached for good. */
    id: id(),
    workspaceId: workspaceId(),
    accountId: uuid('account_id').notNull().unique(),
    data: bytes('data').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.accountId, t.workspaceId],
      foreignColumns: [account.id, account.workspaceId],
    }).onDelete('cascade'),
    check('account_image_size', sql`octet_length(${t.data}) <= 40960`),
  ],
);

export const cardTerms = pgTable(
  'card_terms',
  {
    accountId: uuid('account_id').primaryKey(),
    workspaceId: workspaceId(),
    creditLimit: minor('credit_limit'),
    /** The day of the month when the statement closes, and the last one to pay it. */
    statementDay: integer('statement_day'),
    dueDay: integer('due_day'),
  },
  (t) => [
    foreignKey({
      columns: [t.accountId, t.workspaceId],
      foreignColumns: [account.id, account.workspaceId],
    }).onDelete('cascade'),
    check('card_days', sql`${t.statementDay} between 1 and 31 and ${t.dueDay} between 1 and 31`),
  ],
);

/** Somebody who pays the user their part every month (ADR-0013). */
export const payer = pgTable(
  'payer',
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text('name').notNull(),
    /** What is expected each month. The user can record another amount. */
    amount: minor('amount').notNull(),
    accountId: uuid('account_id').notNull(),
    /** The spending that it lowers. */
    categoryId: uuid('category_id').notNull(),
    /** The first day of the first month to ask for. */
    since: date('since', { mode: 'string' }).notNull(),
    /** Months they don't pay, as YYYY-MM. */
    skipped: jsonb('skipped').$type<string[]>().notNull().default([]),
    archivedAt: at('archived_at'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('payer_id_workspace').on(t.id, t.workspaceId),
    foreignKey({
      columns: [t.accountId, t.workspaceId],
      foreignColumns: [account.id, account.workspaceId],
    }),
    foreignKey({
      columns: [t.categoryId, t.workspaceId],
      foreignColumns: [account.id, account.workspaceId],
    }),
    check('payer_values', sql`${t.amount} > 0 and extract(day from ${t.since}) = 1`),
  ],
);

/** Something the user saves for (ADR-0015). What it has comes from the balance of its account. */
export const goal = pgTable(
  'goal',
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text('name').notNull(),
    target: minor('target').notNull(),
    accountId: uuid('account_id').notNull(),
    /** The first day of the month when it is needed. */
    byMonth: date('by_month', { mode: 'string' }),
    /** The lowest is filled first. */
    position: integer('position').notNull(),
    archivedAt: at('archived_at'),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.accountId, t.workspaceId],
      foreignColumns: [account.id, account.workspaceId],
    }),
    check(
      'goal_values',
      sql`${t.target} > 0 and (${t.byMonth} is null or extract(day from ${t.byMonth}) = 1)`,
    ),
  ],
);

/** Purchases that the bank divides in months (ADR-0019). */
export const installmentPlan = pgTable(
  'installment_plan',
  {
    id: id(),
    workspaceId: workspaceId(),
    /** The card. */
    accountId: uuid('account_id').notNull(),
    /** Only for several purchases together. */
    name: text('name').notNull().default(''),
    count: integer('count').notNull(),
    /** What the bank asks for each month. Without interest it is null, and the parts are equal. */
    monthly: minor('monthly'),
    /** The first day of the month of the first one. */
    firstMonth: date('first_month', { mode: 'string' }).notNull(),
    /** Where the interest goes. */
    categoryId: uuid('category_id').notNull(),
    archivedAt: at('archived_at'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('installment_plan_id_workspace').on(t.id, t.workspaceId),
    foreignKey({
      columns: [t.accountId, t.workspaceId],
      foreignColumns: [account.id, account.workspaceId],
    }),
    foreignKey({
      columns: [t.categoryId, t.workspaceId],
      foreignColumns: [account.id, account.workspaceId],
    }),
    check(
      'installment_plan_values',
      sql`${t.count} between 2 and 120 and (${t.monthly} is null or ${t.monthly} > 0) and extract(day from ${t.firstMonth}) = 1`,
    ),
  ],
);

export const transaction = pgTable(
  'transaction',
  {
    id: id(),
    workspaceId: workspaceId(),
    type: transactionType('type').notNull(),
    status: transactionStatus('status').notNull().default('posted'),
    /** Calendar day used by every report. */
    localDate: date('local_date', { mode: 'string' }).notNull(),
    occurredAt: at('occurred_at'),
    description: text('description').notNull(),
    note: text('note'),
    source: text('source').notNull().default('manual'),
    /** The expense that somebody is paying the user for (ADR-0012). */
    paysBack: uuid('pays_back'),
    /** Who paid their part, and the first day of the month it is for (ADR-0013). */
    payerId: uuid('payer_id'),
    payerMonth: date('payer_month', { mode: 'string' }),
    /** The plan that made it, and which month of it, from zero. */
    planId: uuid('plan_id'),
    planSeq: integer('plan_seq'),
    createdAt: createdAt(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [
    unique('transaction_id_workspace').on(t.id, t.workspaceId),
    index('transaction_by_date').on(t.workspaceId, t.localDate),
    index('transaction_pays_back')
      .on(t.paysBack)
      .where(sql`${t.paysBack} is not null`),
    foreignKey({ columns: [t.paysBack, t.workspaceId], foreignColumns: [t.id, t.workspaceId] }),
    foreignKey({
      columns: [t.payerId, t.workspaceId],
      foreignColumns: [payer.id, payer.workspaceId],
    }),
    foreignKey({
      columns: [t.planId, t.workspaceId],
      foreignColumns: [installmentPlan.id, installmentPlan.workspaceId],
    }),
    uniqueIndex('transaction_plan_month')
      .on(t.planId, t.planSeq)
      .where(sql`${t.planSeq} is not null`),
    uniqueIndex('transaction_payer_month')
      .on(t.payerId, t.payerMonth)
      .where(sql`${t.payerId} is not null and ${t.status} = 'posted'`),
    check(
      'transaction_payer_values',
      sql`(${t.payerId} is null) = (${t.payerMonth} is null) and (${t.payerId} is null or (${t.type} = 'income' and extract(day from ${t.payerMonth}) = 1))`,
    ),
    check('transaction_pays_back_type', sql`${t.paysBack} is null or ${t.type} = 'income'`),
  ],
);

export const posting = pgTable(
  'posting',
  {
    id: id(),
    workspaceId: workspaceId(),
    transactionId: uuid('transaction_id').notNull(),
    accountId: uuid('account_id').notNull(),
    amount: minor('amount').notNull(),
    currency: text('currency').notNull(),
    /** Comes with the expense, such as a tax on it (ADR-0011). */
    charge: boolean('charge').notNull().default(false),
    /** When the charge is a part of the expense: hundredths of a percent. */
    rate: integer('rate'),
    reconciledAt: at('reconciled_at'),
  },
  (t) => [
    foreignKey({
      columns: [t.transactionId, t.workspaceId],
      foreignColumns: [transaction.id, transaction.workspaceId],
    }).onDelete('cascade'),
    // Also guarantees that a posting uses its account's currency.
    foreignKey({
      columns: [t.accountId, t.workspaceId, t.currency],
      foreignColumns: [account.id, account.workspaceId, account.currency],
    }),
    check('posting_not_zero', sql`${t.amount} <> 0`),
    check(
      'posting_rate',
      sql`${t.rate} is null or (${t.charge} and ${t.rate} between 1 and 10000)`,
    ),
    index('posting_by_transaction').on(t.transactionId),
    index('posting_by_account').on(t.workspaceId, t.accountId),
  ],
);

export const installmentPurchase = pgTable(
  'installment_purchase',
  {
    workspaceId: workspaceId(),
    planId: uuid('plan_id').notNull(),
    transactionId: uuid('transaction_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.planId, t.transactionId] }),
    index('installment_purchase_by_transaction').on(t.transactionId),
    foreignKey({
      columns: [t.planId, t.workspaceId],
      foreignColumns: [installmentPlan.id, installmentPlan.workspaceId],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.transactionId, t.workspaceId],
      foreignColumns: [transaction.id, transaction.workspaceId],
    }).onDelete('cascade'),
  ],
);

/** Somebody's part of an expense, which they owe the user (ADR-0017). It is not money yet. */
export const share = pgTable(
  'share',
  {
    id: id(),
    workspaceId: workspaceId(),
    /** The expense. */
    transactionId: uuid('transaction_id').notNull(),
    name: text('name').notNull(),
    amount: minor('amount').notNull(),
    /** The record of their payment. It waits again when that one is deleted. */
    paidBy: uuid('paid_by'),
    /** They won't pay. */
    droppedAt: at('dropped_at'),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.transactionId, t.workspaceId],
      foreignColumns: [transaction.id, transaction.workspaceId],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.paidBy, t.workspaceId],
      foreignColumns: [transaction.id, transaction.workspaceId],
    }),
    unique('share_paid_by').on(t.paidBy),
    index('share_by_transaction').on(t.transactionId),
    check('share_amount', sql`${t.amount} > 0`),
  ],
);

export const tag = pgTable(
  'tag',
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text('name').notNull(),
  },
  (t) => [
    unique('tag_id_workspace').on(t.id, t.workspaceId),
    unique('tag_name').on(t.workspaceId, t.name),
  ],
);

export const transactionTag = pgTable(
  'transaction_tag',
  {
    workspaceId: workspaceId(),
    transactionId: uuid('transaction_id').notNull(),
    tagId: uuid('tag_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.transactionId, t.tagId] }),
    foreignKey({
      columns: [t.transactionId, t.workspaceId],
      foreignColumns: [transaction.id, transaction.workspaceId],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.tagId, t.workspaceId],
      foreignColumns: [tag.id, tag.workspaceId],
    }).onDelete('cascade'),
  ],
);

/* Recurring payments: see ADR-0007 and packages/core/src/recurrence.ts. */

export const recurringRule = pgTable(
  'recurring_rule',
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text('name').notNull(),
    /** Total number of payments, for installments. */
    count: integer('count'),
    /** Not used. `auto_from` replaced it; remove it in a later deploy. */
    autoPost: boolean('auto_post').notNull().default(false),
    /** Payments from this day on are recorded without asking. Null: the user records each one. */
    autoFrom: date('auto_from', { mode: 'string' }),
    /** How everything was before the last change, for Undo (ADR-0009). */
    undo: jsonb('undo'),
    archivedAt: at('archived_at'),
    createdAt: createdAt(),
  },
  (t) => [unique('recurring_rule_id_workspace').on(t.id, t.workspaceId)],
);

const ruleFk = (t: { ruleId: AnyPgColumn; workspaceId: AnyPgColumn }) =>
  foreignKey({
    columns: [t.ruleId, t.workspaceId],
    foreignColumns: [recurringRule.id, recurringRule.workspaceId],
  });
const accountFk = (column: AnyPgColumn, ws: AnyPgColumn) =>
  foreignKey({ columns: [column, ws], foreignColumns: [account.id, account.workspaceId] });

export const ruleVersion = pgTable(
  'rule_version',
  {
    workspaceId: workspaceId(),
    ruleId: uuid('rule_id').notNull(),
    fromSeq: integer('from_seq').notNull(),
    unit: repeatUnit('unit').notNull(),
    every: integer('every').notNull().default(1),
    anchor: date('anchor', { mode: 'string' }).notNull(),
    day: integer('day').notNull(),
    amount: minor('amount').notNull(),
    accountId: uuid('account_id').notNull(),
    categoryId: uuid('category_id').notNull(),
    /** What comes with each payment (ADR-0011). */
    charges: jsonb('charges').$type<Charge[]>().notNull().default([]),
  },
  (t) => [
    primaryKey({ columns: [t.ruleId, t.fromSeq] }),
    ruleFk(t),
    accountFk(t.accountId, t.workspaceId),
    accountFk(t.categoryId, t.workspaceId),
    check(
      'rule_version_values',
      sql`${t.amount} > 0 and ${t.every} > 0 and ${t.day} between 1 and 31 and ${t.fromSeq} >= 0`,
    ),
  ],
);

export const rulePause = pgTable(
  'rule_pause',
  {
    workspaceId: workspaceId(),
    ruleId: uuid('rule_id').notNull(),
    fromSeq: integer('from_seq').notNull(),
    toSeq: integer('to_seq'),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.fromSeq] }), ruleFk(t)],
);

export const occurrence = pgTable(
  'occurrence',
  {
    id: id(),
    workspaceId: workspaceId(),
    ruleId: uuid('rule_id').notNull(),
    /** Position in the series. Identifies the occurrence even if its date moves. */
    seq: integer('seq').notNull(),
    dueDate: date('due_date', { mode: 'string' }).notNull(),
    status: occurrenceStatus('status').notNull().default('pending'),
    skipReason: text('skip_reason'),
    transactionId: uuid('transaction_id'),
    overrideAmount: minor('override_amount'),
    overrideDate: date('override_date', { mode: 'string' }),
    overrideAccountId: uuid('override_account_id'),
    overrideCategoryId: uuid('override_category_id'),
    overrideCharges: jsonb('override_charges').$type<Charge[]>(),
  },
  (t) => [
    unique('occurrence_seq').on(t.ruleId, t.seq),
    unique('occurrence_transaction').on(t.transactionId),
    ruleFk(t),
    accountFk(t.overrideAccountId, t.workspaceId),
    accountFk(t.overrideCategoryId, t.workspaceId),
    foreignKey({
      columns: [t.transactionId, t.workspaceId],
      foreignColumns: [transaction.id, transaction.workspaceId],
    }),
    check(
      'occurrence_posted_has_transaction',
      sql`${t.status} <> 'posted' or ${t.transactionId} is not null`,
    ),
  ],
);

/**
 * How much to spend on a category each month, from a month on (ADR-0010). A change adds a row, so
 * past months keep what they had. No amount: from then on there is no budget.
 */
export const budget = pgTable(
  'budget',
  {
    workspaceId: workspaceId(),
    categoryId: uuid('category_id').notNull(),
    /** The first day of the month. */
    fromMonth: date('from_month', { mode: 'string' }).notNull(),
    amount: minor('amount'),
  },
  (t) => [
    primaryKey({ columns: [t.categoryId, t.fromMonth] }),
    accountFk(t.categoryId, t.workspaceId),
    check('budget_values', sql`${t.amount} > 0 and extract(day from ${t.fromMonth}) = 1`),
  ],
);

export const importBatch = pgTable(
  'import_batch',
  {
    id: id(),
    workspaceId: workspaceId(),
    source: text('source').notNull(),
    exportId: text('export_id').notNull(),
    summary: jsonb('summary').notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique('import_batch_id_workspace').on(t.id, t.workspaceId)],
);

/** Remembers every imported item, so importing the same file twice adds nothing. */
export const importItem = pgTable(
  'import_item',
  {
    workspaceId: workspaceId(),
    source: text('source').notNull(),
    externalId: text('external_id').notNull(),
    batchId: uuid('batch_id').notNull(),
    entity: text('entity').notNull(),
    entityId: uuid('entity_id').notNull(),
    /** Fingerprint of the imported content, to notice edits made later in the old app. */
    contentHash: text('content_hash').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.source, t.externalId] }),
    foreignKey({
      columns: [t.batchId, t.workspaceId],
      foreignColumns: [importBatch.id, importBatch.workspaceId],
    }),
  ],
);
