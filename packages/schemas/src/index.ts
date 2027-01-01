/*
 * What travels between the app and the API. Amounts are whole cents written as text,
 * because JSON has no integer type that is safe for money.
 */

import type { Charge } from '@mullu/core';

export type {
  AccountChange,
  BalanceChange,
  CardTerms,
  CategoryChange,
  GoalChange,
  NewAccount,
  NewCategory,
  Installments,
  NewGoal,
  NewInstallments,
  PlanChange,
  DropShares,
  PayShares,
  SharesChange,
  NewPayer,
  NewRecord,
  NewRule,
  PayerChange,
  PaymentChange,
  RecordChange,
  RuleChange,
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
/** Where money is kept and not spent, so it can be for a goal. */
export const goalKinds = ['savings', 'investment'] as const satisfies readonly AccountKind[];
export const holdsGoals = (kind: AccountKind) =>
  (goalKinds as readonly AccountKind[]).includes(kind);
/** Where money can be set aside each month: it is still the user's, or it lowers a debt. */
export const asideKinds = [
  'savings',
  'investment',
  'loan',
] as const satisfies readonly AccountKind[];
export const canSetAside = (kind: AccountKind) =>
  (asideKinds as readonly AccountKind[]).includes(kind);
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
/** Until the user decides: money invested is not at hand, so it stays out of the total. */
export const countsByKind = (kind: AccountKind) => kind !== 'investment';

/** The limit and the dates of a credit card. Amounts are cents. */
export interface Card {
  limit: string | null;
  /** What can still be used. Below zero when more was spent. */
  available: string | null;
  statementDay: number | null;
  dueDay: number | null;
  /** The last one that closed. Null without the two days. */
  statement: {
    cut: string;
    due: string;
    /** When the next one closes. */
    next: string;
    /** What is left to pay of it. */
    toPay: string;
  } | null;
}

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  /** Cents. Negative when money is owed. */
  balance: string;
  /** Cents an investment gained, negative when it lost. The rest of its balance was put in. */
  gain: string | null;
  /** Null until the user chooses one. */
  icon: AccountIcon | null;
  color: AccountColor | null;
  /** The ID of its picture, which goes before the icon. */
  image: string | null;
  /** Always true in a deleted one. */
  hidden: boolean;
  /** Only its name matters, for its records. It is in no list and no total. */
  deleted: boolean;
  /** Already chosen when a record is added. At most one. */
  isDefault: boolean;
  /** Whether `total` adds it. */
  inTotal: boolean;
  /** Only in credit cards, once the user says its limit or its dates. */
  card: Card | null;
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

/** What others paid the user for an expense. */
export interface PaidBack {
  total: string;
  from: { name: string; amount: string }[];
}
/** The installments that a record belongs to. */
export interface RecordPlan {
  id: string;
  accountId: string;
  count: number;
  /** How many purchases are together. */
  purchases: number;
  /** Which month it is, from one. Null in the purchase itself. */
  number: number | null;
}
/** Purchases that the bank divides in months. Amounts are cents. */
export interface InstallmentPlan {
  id: string;
  /** Empty when neither the user nor its only purchase has one. */
  name: string;
  /** The card. */
  accountId: string;
  /** Where the interest goes. */
  categoryId: string;
  count: number;
  /** What the bank asks for. Null without interest. */
  monthly: string | null;
  /** YYYY-MM. */
  first: string;
  /** What was bought, and the interest of all the months. */
  total: string;
  interest: string;
  /** Months that already came. */
  done: number;
  /** What was bought and is in none of them. */
  left: string;
  /** The ones to come, interest included. */
  next: { month: string; amount: string }[];
  purchases: { id: string; name: string; date: string; amount: string; categoryId: string }[];
}
/** What somebody owes the user for their part of an expense. */
export interface Share {
  id: string;
  name: string;
  amount: string;
}
/** A person, with all they owe. The oldest goes first. */
export interface Debtor {
  name: string;
  total: string;
  shares: (Share & { expense: PaysBack })[];
}
/** The expense that somebody paid the user for. */
export interface PaysBack {
  id: string;
  name: string;
  date: string;
  categoryId: string | null;
}

export interface LedgerRecord {
  id: string;
  /** An installment is a part of a purchase, in the month when it counts. */
  type: 'expense' | 'income' | 'transfer' | 'adjustment' | 'installment';
  date: string;
  /** Empty when the user gave no name: show the category. */
  name: string;
  /** Cents. Only adjustments and money returned can be negative. */
  amount: string;
  /** The amount and its charges, or an income less them: what the account loses or gains. */
  total: string;
  /** What came with an expense or was taken from an income, such as a tax or a fee. */
  charges: Charge[];
  /** Null in imported records that never had an account. */
  accountId: string | null;
  toAccountId: string | null;
  categoryId: string | null;
  /** Cents a transfer cost, on top of its amount. Its category is `categoryId`. */
  fee: string | null;
  /** Only in expenses that others paid for. */
  paidBack: PaidBack | null;
  plan: RecordPlan | null;
  /** Only in expenses: who has not paid their part. */
  owed: Share[];
  /** Only in money that came in for an expense. Its category is the one of that expense. */
  paysBack: PaysBack | null;
  /** The recurring payment it belongs to. */
  ruleId: string | null;
  /** Only in the list of one account: cents that entered it, negative when they left. */
  change?: string;
}

/** How often something repeats: a unit, and every how many. */
export const repeats = ['week:1', 'week:2', 'month:1', 'month:3', 'month:6', 'year:1'] as const;
export type Repeat = (typeof repeats)[number];

/** One payment of a recurring series: recorded, skipped or still to come. */
export interface Payment {
  ruleId: string;
  name: string;
  type: 'expense' | 'income' | 'transfer';
  /** Its position in the series. */
  seq: number;
  date: string;
  amount: string;
  /** The amount and its charges, or an income less them: what the account loses or gains. */
  total: string;
  charges: Charge[];
  accountId: string;
  /** Only in transfers, which have no category. */
  toAccountId: string | null;
  categoryId: string | null;
  status: 'pending' | 'posted' | 'skipped';
  /** Its record, once there is one. */
  recordId: string | null;
  paidBack: PaidBack | null;
  skipReason: string | null;
}

export interface RuleSummary {
  id: string;
  name: string;
  repeat: Repeat;
  /** Records itself on its day, instead of waiting for the user. */
  auto: boolean;
  stopped: boolean;
  next: Payment | null;
}
export interface RuleDetail extends RuleSummary {
  /** Oldest first, up to some months from now. */
  payments: Payment[];
}

export const scopes = ['one', 'future', 'all'] as const;
export type PaymentScope = (typeof scopes)[number];
/** For each scope, how many past records would change, or why it is not possible. */
export type ChangePreview = Record<PaymentScope, { past: number } | { error: ErrorCode }>;

/** Somebody who pays the user their part every month. Months are YYYY-MM. */
export interface Payer {
  id: string;
  name: string;
  /** What is expected each month. */
  amount: string;
  accountId: string;
  categoryId: string;
  /** Months up to this one without a payment, the oldest first. */
  waiting: string[];
  /** Next month, unless it is already paid. */
  next: string | null;
  /** Months they don't pay. */
  skipped: string[];
  /** The day of their last payment. */
  lastPaid: string | null;
}

/** Something the user saves for. Amounts are cents. */
export interface Goal {
  id: string;
  name: string;
  accountId: string;
  target: string;
  /** What its account has for it, once the goals before it are full. */
  saved: string;
  missing: string;
  /** The month when it is needed, as YYYY-MM. */
  by: string | null;
  /** What to save each month to have it by then. Null without a month, once full, or too late. */
  monthly: string | null;
}

/** What is free to spend until the next income. Cents, negative when they leave. */
export interface UntilPaid {
  /** The income it waits for. Null without one in the next 31 days: it looks that far instead. */
  payday: { name: string; date: string } | null;
  /** In the everyday accounts that count in the total. */
  everyday: string;
  /** In the cards that count, negative when owed. Null when there are none. */
  cards: string | null;
  /** Installments that the cards ask for after that. Already left out of `cards`. */
  later: string | null;
  /** What changes that money before then. */
  payments: { ruleId: string; seq: number; name: string; date: string; change: string }[];
  left: string;
  /** Null when nothing is left. */
  perDay: string | null;
}

/** Everything the main screens need, in one request. */
export interface Book {
  workspace: { id: string; name: string; currency: string; timeZone: string };
  user: { name: string; email: string };
  today: string;
  /** What is held minus what is owed in the accounts that count, in the workspace's currency. */
  total: string;
  /** The same for the accounts that don't count. Null when there are none. */
  notInTotal: string | null;
  /** Cents in the visible accounts of each section. */
  groups: Record<AccountGroup, string>;
  month: {
    spending: string;
    income: string;
    /** Main categories with spending this month or a budget, the largest first. */
    spentIn: CategorySpending[];
    /** Main categories that received money this month, the largest first. */
    receivedFrom: CategorySpending[];
  };
  /** This month's budgets together. Null when there are none. */
  budget: BudgetTotal | null;
  /** What to set aside this month. Null when nothing is planned. */
  aside: Aside | null;
  accounts: Account[];
  categories: Category[];
  /** Recurring payments, the next one to happen first. Stopped ones go last. */
  rules: RuleSummary[];
  /** Late, and due in the next 31 days. */
  upcoming: Payment[];
  /** Cents to pay in `upcoming`: spending only. */
  upcomingTotal: string;
  /** Null when nothing is known to be coming. */
  untilPaid: UntilPaid | null;
  payers: Payer[];
  installments: InstallmentPlan[];
  /** People who owe the user their part of an expense. */
  owed: Debtor[];
  /** Names to choose from when splitting an expense. */
  people: string[];
  /** The ones of an account are in the order they are filled. */
  goals: Goal[];
  recent: LedgerRecord[];
  trash: LedgerRecord[];
}

export interface BudgetTotal {
  limit: string;
  /** Only in the categories that have a budget. */
  spent: string;
  /** Below zero when more was spent. */
  left: string;
}
export interface MonthTotal {
  month: string;
  spending: string;
  income: string;
  saved: string;
}
export interface CategorySpending {
  id: string;
  /** For a main category, with all its subcategories. */
  spent: string;
  /** Recorded in the category itself, in none of its subcategories. */
  direct: string;
  limit: string | null;
  left: string | null;
}
/** What a normal month costs, from the full months of one year. */
export interface Averages {
  /** Full months with the book in use. The current month never counts. */
  months: number;
  /** Each month, in the whole book. */
  spending: string;
  income: string;
  /** Spending and income categories, the largest first. Empty without a full month. */
  categories: CategoryAverage[];
}
export interface CategoryAverage {
  id: string;
  /** In those months, with all its subcategories. */
  total: string;
  average: string;
  /** In how many of them something was recorded. */
  used: number;
}
/** What the user wants to move each month to savings, investments or loans, and what was moved. */
export interface Aside {
  planned: string;
  moved: string;
  /** What is still to be moved, the accounts that have more than planned apart. */
  missing: string;
  /** Only accounts with a plan. */
  accounts: { id: string; planned: string; moved: string; missing: string }[];
}
/** What was received and not spent, and where it is. */
export interface Saved {
  total: string;
  /** In savings, investments and loans. Below zero when more was taken out. */
  moved: string;
  /** In everyday accounts, less what was bought with the cards. */
  rest: string;
}
/** What this month's income is for. */
export interface MonthPlan {
  /** Received, and recurring income still to come this month. */
  income: string;
  pending: string;
  budgets: string;
  /** Spent over a budget, or where there is none. */
  outside: string;
  aside: string;
  /** Below zero when more is planned than received. */
  free: string;
}
/** Where the money went in a month, and how its year is going. */
export interface Spending {
  month: string;
  /** The oldest month with records. */
  first: string;
  total: MonthTotal;
  /** Categories with spending or a budget, the largest first. */
  categories: CategorySpending[];
  /** Income categories with money received, the largest first. `spent` is what came in. */
  sources: CategorySpending[];
  budget: BudgetTotal | null;
  /** Spent in this month where there is no budget. */
  unbudgeted: string;
  /** Null when nothing is planned. */
  aside: Aside | null;
  saved: Saved;
  /** Only in the current month. */
  plan: MonthPlan | null;
  year: {
    months: MonthTotal[];
    spending: string;
    income: string;
    saved: string;
    /** Part of the income that was kept, in percent. Null without income. */
    rate: number | null;
  };
  /** Of the same year. */
  averages: Averages;
}

/**
 * Every record of one month, newest first. For a single account or category, `spending` and `income` are all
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

/** Whole months, newest first. Months without records are not there. */
export interface History {
  months: Omit<MonthRecords, 'first'>[];
  /** Ask again with this to get older ones. Null when there are no more. */
  before: string | null;
}

/** Records of any date that match what was typed. */
export interface SearchResult {
  /** All that match. `records` has only the newest. */
  count: number;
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
  'account-in-use',
  'future-date',
  'currency-mismatch',
  'is-recurring',
  'in-installments',
  'category-depth',
  'already-recorded',
  'date-too-early',
  'undo-late',
  'already-used',
  'unexpected',
] as const;
export type ErrorCode = (typeof errorCodes)[number];
