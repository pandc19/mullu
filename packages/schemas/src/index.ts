/*
 * What travels between the app and the API. Amounts are whole cents written as text,
 * because JSON has no integer type that is safe for money.
 */

export type {
  AccountChange,
  BalanceChange,
  CategoryChange,
  NewAccount,
  NewCategory,
  NewRecord,
} from './requests.ts';

export const accountKinds = ['bank', 'savings', 'cash', 'card', 'investment', 'loan'] as const;
export type AccountKind = (typeof accountKinds)[number];
/** The sections of the accounts screen, in order. */
export const accountGroups = {
  everyday: ['bank', 'cash'],
  savings: ['savings'],
  cards: ['card'],
  investments: ['investment'],
  loans: ['loan'],
} as const satisfies Record<string, readonly AccountKind[]>;
export type AccountGroup = keyof typeof accountGroups;
export const groupOf = (kind: AccountKind) =>
  (Object.keys(accountGroups) as AccountGroup[]).find((group) =>
    (accountGroups[group] as readonly AccountKind[]).includes(kind),
  )!;
/** What an account can look like. The app draws each icon. */
export const accountIcons = [
  'bank',
  'card',
  'cash',
  'wallet',
  'safe',
  'chart',
  'calendar',
  'house',
  'car',
  'travel',
  'gift',
  'heart',
  'study',
  'work',
  'phone',
  'star',
] as const;
export type AccountIcon = (typeof accountIcons)[number];
export const accountColors = [
  'coral',
  'pink',
  'violet',
  'blue',
  'sea',
  'green',
  'gold',
  'grey',
] as const;
export type AccountColor = (typeof accountColors)[number];
/** Accounts where the balance is money the user owes. */
export const isDebt = (kind: AccountKind) => kind === 'card' || kind === 'loan';

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  /** Cents. Negative when money is owed. */
  balance: string;
  /** Null until the user chooses one. */
  icon: AccountIcon | null;
  color: AccountColor | null;
  /** The ID of its picture, which goes before the icon. */
  image: string | null;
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
  /** Null in imported records that never had an account. */
  accountId: string | null;
  toAccountId: string | null;
  categoryId: string | null;
  recurring: boolean;
  /** Only in the list of one account: cents that entered it, negative when they left. */
  change?: string;
}

/** Everything the main screens need, in one request. */
export interface Book {
  workspace: { id: string; name: string; currency: string; timeZone: string };
  user: { name: string; email: string };
  today: string;
  /** Everything held minus everything owed, in the workspace's currency. */
  total: string;
  /** Cents in the visible accounts of each section. */
  groups: Record<AccountGroup, string>;
  month: { spending: string; income: string };
  accounts: Account[];
  categories: Category[];
  recent: LedgerRecord[];
  trash: LedgerRecord[];
}

/**
 * Every record of one month, newest first. For a single account, `spending` and `income` are all
 * the money that left and entered it, transfers included.
 */
export interface MonthRecords {
  month: string;
  /** The oldest month with records. */
  first: string;
  spending: string;
  income: string;
  records: LedgerRecord[];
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
