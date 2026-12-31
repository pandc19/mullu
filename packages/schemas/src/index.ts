/*
 * What travels between the app and the API. Amounts are whole cents written as text,
 * because JSON has no integer type that is safe for money.
 */

export type {
  AccountChange,
  CategoryChange,
  NewAccount,
  NewCategory,
  NewRecord,
} from './requests.ts';

export const accountKinds = ['bank', 'savings', 'cash', 'card', 'investment', 'loan'] as const;
export type AccountKind = (typeof accountKinds)[number];
/** Accounts where the balance is money the user owes. */
export const isDebt = (kind: AccountKind) => kind === 'card' || kind === 'loan';

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  /** Cents. Negative when money is owed. */
  balance: string;
  hidden: boolean;
}

export interface Category {
  id: string;
  type: 'expense' | 'income';
  name: string;
  /** Set while the user has not renamed a starter category: show it in their language. */
  starterKey: string | null;
  parentId: string | null;
  hidden: boolean;
  records: number;
}

export interface LedgerRecord {
  id: string;
  type: 'expense' | 'income' | 'transfer' | 'adjustment';
  date: string;
  /** Empty when the user gave no name: show the category. */
  name: string;
  /** Cents. Only adjustments and money returned can be negative. */
  amount: string;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  recurring: boolean;
}

/** Everything the main screens need, in one request. */
export interface Book {
  workspace: { id: string; name: string; currency: string; timeZone: string };
  user: { name: string; email: string };
  today: string;
  /** Everything held minus everything owed, in the workspace's currency. */
  total: string;
  month: { spending: string; income: string };
  accounts: Account[];
  categories: Category[];
  recent: LedgerRecord[];
  trash: LedgerRecord[];
}

/** The app shows its own text for each code, in the user's language. */
export const errorCodes = [
  'signed-out',
  'no-workspace',
  'not-found',
  'invalid',
  'name-taken',
  'future-date',
  'currency-mismatch',
  'is-recurring',
  'category-depth',
  'already-used',
  'unexpected',
] as const;
export type ErrorCode = (typeof errorCodes)[number];
