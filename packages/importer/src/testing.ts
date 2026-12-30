import type { Row, Sheets } from './workbook.ts';

/* A small invented export with the same shape and the same traps as a real one. */

const flags = { status: 0, has_been_debited: true, ignore: false };
const at = (date: string, time = '15:00:00.000') => `${date}T${time}Z`;

export const record = (id: string, date: string, amount: number, extra: Row = {}): Row => ({
  source_uid: id,
  category_id: 'food',
  subcategory_id: null,
  account_id: 'card',
  occurred_at_utc: at(date),
  original_currency: 'USD',
  original_amount: amount,
  is_income: false,
  note: null,
  booking_id: null,
  ...flags,
  ...extra,
});
export const move = (id: string, date: string, amount: number, extra: Row = {}): Row => ({
  source_uid: id,
  entry_type: 'transfer',
  counterpart_entry_id: null,
  account_id: 'bank',
  counterpart_account_id: null,
  occurred_at_utc: at(date),
  is_income: false,
  original_currency: 'USD',
  original_amount: amount,
  note: null,
  ...flags,
  ...extra,
});
const account = (id: string, type: 0 | 1, limit: number, liability: number): Row => ({
  source_uid: id,
  name: ` ${id[0]!.toUpperCase()}${id.slice(1)} `,
  currency: 'USD',
  account_type: type,
  credit_limit: limit,
  liability,
  statement_day: type ? 0 : 18,
  bill_day: type ? 0 : 3,
  start_date_utc: at('2026-01-01'),
});
const model = (
  id: string,
  name: string,
  amount: number,
  end: string | null,
  note: string | null = null,
): Row => ({
  source_uid: id,
  ledger_id: 'main',
  account_id: 'card',
  name,
  note,
  currency: 'USD',
  amount,
  Cycle: 'Monthly',
  payment_date_utc: at('2026-01-06'),
  end_date_utc: end,
});
const charge = (id: string, model: string, date: string, amount: number): Row => ({
  source_uid: id,
  subscription_id: model,
  currency: 'USD',
  amount,
  account_id: 'card',
  occurred_at_utc: at(date),
  has_been_debited: true,
});

export function sampleExport(): Sheets {
  const internet = { booking_id: 'net', category_id: 'home' };
  const sheets: Sheets = {
    Accounts: [
      account('bank', 1, 1000, 0),
      account('savings', 1, 0, 0),
      account('card', 0, 5000, 200),
    ],
    Categories: [
      { source_uid: 'food', name: 'Food', is_income: false },
      { source_uid: 'home', name: 'Home', is_income: false },
      { source_uid: 'salary', name: 'Salary', is_income: true },
      { source_uid: 'subscription:main', name: 'Subscription', is_income: false },
    ],
    Subcategories: [{ source_uid: 'dinner', category_id: 'food', name: 'Dinner ' }],
    Records: [
      record('r1', '2026-01-10', 34.48999999999999, {
        subcategory_id: 'dinner',
        note: ' Pizza  place ',
      }),
      record('r2', '2026-01-31', 2000, {
        is_income: true,
        category_id: 'salary',
        account_id: 'bank',
      }),
      // 21:30 on March 1 in Guayaquil.
      record('r3', '2026-03-02', 10, { occurred_at_utc: at('2026-03-02', '02:30:00.000') }),
      record('n1', '2026-01-05', 30, internet),
      record('n2', '2026-02-01', 30, internet),
      record('n3', '2026-03-01', 0, { ...internet, note: 'Covered by credit' }),
      record('n4', '2026-04-01', 35, internet),
    ],
    AccountTransactions: [
      move('t1', '2026-02-02', 100, {
        counterpart_entry_id: 't2',
        counterpart_account_id: 'savings',
      }),
      move('t2', '2026-02-02', 100, {
        counterpart_entry_id: 't1',
        counterpart_account_id: 'bank',
        account_id: 'savings',
        is_income: true,
      }),
      move('f1', '2026-02-02', 0.4, { entry_type: 'fee', counterpart_account_id: 'savings' }),
      move('t3', '2026-02-10', 25, { note: 'Raffle' }),
      move('a1', '2026-02-11', 5, { entry_type: 'balance_adjustment', is_income: true }),
    ],
    SubscriptionModels: [
      model('s1', 'Films', 12, null),
      model('s2', 'Music', 7, at('2026-02-20'), 'Family'),
    ],
    SubscriptionRecords: [
      charge('c1', 's1', '2026-01-06', 10),
      charge('c2', 's1', '2026-02-06', 10),
      charge('c3', 's1', '2026-04-06', 12),
      charge('c4', 's2', '2026-01-06', 7),
      charge('c5', 's2', '2026-02-06', 7),
    ],
    RecordLabels: [
      { record_id: 'r1', label: 'Delivery' },
      { record_id: 'n1', label: 'FastNet' },
      { record_id: 'n2', label: 'FastNet' },
    ],
    Ledgers: [{ source_uid: 'main' }],
    Savings: [],
    SavingRecords: [],
    Loans: [],
    LoanRecords: [],
    Attachments: [],
  };
  return withManifest(sheets);
}

export function withManifest(sheets: Sheets): Sheets {
  const counts = {
    records_count: 'Records',
    account_transactions_count: 'AccountTransactions',
    accounts_count: 'Accounts',
    subscription_records_count: 'SubscriptionRecords',
    subscription_models_count: 'SubscriptionModels',
  };
  const values: Row = {
    format_id: 'com.budget.portable-xlsx',
    schema_version: 7,
    export_id: 'sample',
    exported_at_utc: at('2026-04-10'),
    timezone: 'America/Guayaquil',
    base_currency: 'USD',
    ...Object.fromEntries(
      Object.entries(counts).map(([key, sheet]) => [key, sheets[sheet]!.length]),
    ),
  };
  return { ...sheets, _Manifest: Object.entries(values).map(([key, value]) => ({ key, value })) };
}
