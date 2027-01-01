import { z } from 'zod';
import { accountColors, accountIcons, accountKinds, repeats, scopes } from './index.ts';

/* What the app may send. Only the API checks it, so the validator stays out of the app. */

const id = z.uuid();
const name = z.string().trim().min(1).max(80);
const cents = z
  .string()
  .regex(/^-?\d{1,15}$/)
  .transform((text) => BigInt(text));
const positiveCents = cents.refine((amount) => amount > 0n);
const day = z.iso.date();

/** What comes with an expense or is taken from an income: a part of it, in hundredths of a percent, or a typed amount. */
const charges = z
  .array(
    z.union([
      z.strictObject({ categoryId: id, rate: z.int().min(1).max(10_000) }),
      z.strictObject({ categoryId: id, cents: z.string().regex(/^[1-9]\d{0,11}$/) }),
    ]),
  )
  .max(4);

const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);

/** Who owes a part of an expense. */
export const shares = z.array(z.object({ id, name, amount: positiveCents })).max(20);

/** How the bank divides purchases. `monthly` is null without interest. */
const terms = {
  count: z.int().min(2).max(120),
  monthly: positiveCents.nullable(),
  first: month,
  /** Where the interest goes. */
  categoryId: id,
};
export const installments = z.object({ id, ...terms });
/** Purchases of one card, already recorded. */
export const newInstallments = installments.extend({
  name: z.string().trim().max(80),
  accountId: id,
  records: z.array(id).min(1).max(200),
});
export const planChange = z.object(terms).partial().extend({ removed: z.boolean().optional() });

const record = { id, amount: positiveCents, date: day, name: z.string().trim().max(80) };
export const newRecord = z.discriminatedUnion('type', [
  z.object({
    type: z.enum(['expense', 'income']),
    ...record,
    accountId: id,
    /** Income in a spending category is what others paid for it, and lowers that spending. */
    categoryId: id,
    /** Not in what others pay for an expense. In income they come out of `amount`. */
    charges: charges.optional(),
    /** Only in income: the expense it pays for. Its category is used instead of `categoryId`. */
    paysBack: id.optional(),
    /** Only in income: who pays their part every month, and the month it is for. */
    payer: z.object({ id, month }).optional(),
    /** Only in expenses: what others owe for their part. */
    shares: shares.optional(),
    /** Only in expenses paid with a credit card. */
    installments: installments.optional(),
  }),
  z.object({
    type: z.literal('transfer'),
    ...record,
    accountId: id,
    toAccountId: id,
    fee: z.object({ amount: positiveCents, categoryId: id }).optional(),
  }),
]);

/** What is left out stays as it is. Its type can't change. */
export const recordChange = z.object({
  amount: positiveCents.optional(),
  date: day.optional(),
  name: record.name.optional(),
  accountId: id.optional(),
  /** Only in transfers. */
  toAccountId: id.optional(),
  fee: z.object({ amount: positiveCents, categoryId: id }).nullable().optional(),
  /** Not in transfers. */
  categoryId: id.optional(),
  /** Not in transfers. All of them: what is not here is taken out. */
  charges: charges.optional(),
  /** Only in income. Null lets go of it: `categoryId` says where it goes. */
  paysBack: id.nullable().optional(),
});

/*
 * Changes to a recurring payment. `change` is a new ID each time: sending the same one twice does
 * nothing, and Undo names the change it takes back.
 */
const repeat = z.enum(repeats);
const change = id;
export const newRule = z.object({ id, change, repeat, auto: z.boolean(), record: newRecord });
/** `name` is used when the record has none, such as its category's. */
export const newRuleFromRecord = newRule.omit({ record: true }).extend({ name });
export const ruleChange = z.object({
  change,
  name: name.optional(),
  repeat: repeat.optional(),
  auto: z.boolean().optional(),
  // From the next payment on.
  amount: positiveCents.optional(),
  date: day.optional(),
});
export const justChange = z.object({ change });
export const skipPayment = z.object({
  change,
  reason: z.string().trim().max(80).optional(),
});
const paymentFields = {
  amount: positiveCents.optional(),
  date: day.optional(),
  accountId: id.optional(),
  toAccountId: id.optional(),
  categoryId: id.optional(),
  charges: charges.optional(),
};
export const paymentChange = z.object(paymentFields);
export const editPayment = z.object({ change, scope: z.enum(scopes), ...paymentFields });
export const recordPayment = z.object({ change, record: id, ...paymentFields });

export const sharesChange = z.object({ shares });
/** What somebody paid, for one or more of their parts. */
export const payShares = z.object({
  date: day,
  accountId: id,
  payments: z
    .array(z.object({ record: id, share: id, amount: positiveCents }))
    .min(1)
    .max(200),
});
export const undoPayments = z.object({ records: z.array(id).min(1).max(200) });
export const dropShares = z.object({ shares: z.array(id).min(1).max(200), dropped: z.boolean() });

/** Something to save for. `by` is the month when it is needed. */
export const newGoal = z.object({
  id,
  name,
  target: positiveCents,
  accountId: id,
  by: month.nullable(),
});
export const goalChange = newGoal
  .omit({ id: true })
  .partial()
  .extend({
    /** Fills it before the others of its account. */
    first: z.literal(true).optional(),
    removed: z.boolean().optional(),
  });

/** Somebody who pays every month. `paid` records the first month at once. */
export const newPayer = z.object({
  id,
  name,
  amount: positiveCents,
  accountId: id,
  categoryId: id,
  since: month,
  paid: z.object({ record: id, date: day }).optional(),
});
export const payerChange = z.object({
  name: name.optional(),
  amount: positiveCents.optional(),
  accountId: id.optional(),
  categoryId: id.optional(),
  /** A month they don't pay, and one to ask for again. */
  skip: month.optional(),
  ask: month.optional(),
  /** Nothing more is expected. What they paid stays. */
  removed: z.boolean().optional(),
});

export const newCategory = z.object({
  id,
  type: z.enum(['expense', 'income']),
  name,
  parentId: id.nullable(),
});
export const categoryChange = z.object({
  name: name.optional(),
  parentId: id.nullable().optional(),
  hidden: z.boolean().optional(),
});

/** `balance` is what the account holds or, for a card or loan, what is owed. */
export const newAccount = z.object({ id, name, kind: z.enum(accountKinds), balance: cents });
export const accountChange = z.object({
  name: name.optional(),
  kind: z.enum(accountKinds).optional(),
  icon: z.enum(accountIcons).optional(),
  color: z.enum(accountColors).optional(),
  /** A JPEG in base64 (at most 40 KB once decoded), or null to go back to the icon. */
  image: z.base64().max(54_616).nullable().optional(),
  hidden: z.boolean().optional(),
  deleted: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  inTotal: z.boolean().optional(),
});

const dayOfMonth = z.int().min(1).max(31).nullable();
/** The two days go together. */
export const cardTerms = z
  .object({ limit: positiveCents.nullable(), statementDay: dayOfMonth, dueDay: dayOfMonth })
  .refine((card) => (card.statementDay === null) === (card.dueDay === null));

/**
 * What the account really holds or, for a card or loan, what is really owed. With `record`, the
 * difference is a line dated today. Without it, the starting balance changes and no line appears.
 */
export const balanceChange = z.object({ id, balance: cents, record: z.boolean() });

export const recordsQuery = z.object({
  month,
  account: id.optional(),
  category: id.optional(),
});
/** Every month with records, the newest first, some at a time. */
export const historyQuery = z.object({ account: id.optional(), before: month.optional() });
export const searchQuery = z.object({ text: z.string().trim().min(1).max(80) });
export const spendingQuery = z.object({ month, category: id.optional() });
/** From this month on, for main spending categories and for accounts where money is set aside. What is not named stays as it is. */
export const budgetChange = z.object({
  budgets: z
    .array(z.object({ categoryId: id, amount: positiveCents.nullable() }))
    .min(1)
    .max(200),
});

export type NewRecord = z.input<typeof newRecord>;
export type NewRule = z.input<typeof newRule>;
export type RuleChange = z.input<typeof ruleChange>;
export type PaymentChange = z.input<typeof paymentChange>;
export type NewPayer = z.input<typeof newPayer>;
export type Installments = z.input<typeof installments>;
export type NewInstallments = z.input<typeof newInstallments>;
export type PlanChange = z.input<typeof planChange>;
export type SharesChange = z.input<typeof sharesChange>;
export type PayShares = z.input<typeof payShares>;
export type DropShares = z.input<typeof dropShares>;
export type NewGoal = z.input<typeof newGoal>;
export type PayerChange = z.input<typeof payerChange>;
export type GoalChange = z.input<typeof goalChange>;
export type NewCategory = z.input<typeof newCategory>;
export type CardTerms = z.input<typeof cardTerms>;
export type CategoryChange = z.input<typeof categoryChange>;
export type RecordChange = z.input<typeof recordChange>;
export type NewAccount = z.input<typeof newAccount>;
export type BalanceChange = z.input<typeof balanceChange>;
export type AccountChange = z.input<typeof accountChange>;
