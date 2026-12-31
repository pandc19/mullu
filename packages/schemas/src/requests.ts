import { z } from 'zod';
import { accountColors, accountIcons, accountKinds } from './index.ts';

/* What the app may send. Only the API checks it, so the validator stays out of the app. */

const id = z.uuid();
const name = z.string().trim().min(1).max(80);
const cents = z
  .string()
  .regex(/^-?\d{1,15}$/)
  .transform((text) => BigInt(text));
const positiveCents = cents.refine((amount) => amount > 0n);
const day = z.iso.date();

const record = { id, amount: positiveCents, date: day, name: z.string().trim().max(80) };
export const newRecord = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['expense', 'income']), ...record, accountId: id, categoryId: id }),
  z.object({
    type: z.literal('transfer'),
    ...record,
    accountId: id,
    toAccountId: id,
    fee: z.object({ amount: positiveCents, categoryId: id }).optional(),
  }),
]);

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
});

/**
 * What the account really holds or, for a card or loan, what is really owed. With `record`, the
 * difference is a line dated today. Without it, the starting balance changes and no line appears.
 */
export const balanceChange = z.object({ id, balance: cents, record: z.boolean() });

export const recordsQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  account: id.optional(),
});

export type NewRecord = z.input<typeof newRecord>;
export type NewCategory = z.input<typeof newCategory>;
export type CategoryChange = z.input<typeof categoryChange>;
export type NewAccount = z.input<typeof newAccount>;
export type BalanceChange = z.input<typeof balanceChange>;
export type AccountChange = z.input<typeof accountChange>;
