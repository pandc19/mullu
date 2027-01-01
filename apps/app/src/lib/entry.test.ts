import type { Category, LedgerRecord } from '@mullu/schemas';
import { expect, it } from 'vitest';
import { mainCategories, press, usual } from './entry';

const typed = (keys: string[]) => keys.reduce(press, '');

it('types amounts with at most two decimals', () => {
  expect(typed(['6', '.', '5', '0', '9'])).toBe('6.50');
  expect(typed(['.', '5'])).toBe('0.5');
  expect(typed(['0', '0', '7'])).toBe('7');
  expect(typed(['1', '.', '.', '2'])).toBe('1.2');
  expect(typed([...'123456789'])).toBe('1234567');
  expect(typed(['1', '2', 'del'])).toBe('1');
});

const record = (changes: Partial<LedgerRecord>): LedgerRecord => ({
  id: 'r',
  type: 'expense',
  date: '2026-01-01',
  name: 'Coffee',
  amount: '250',
  total: '250',
  charges: [],
  paidBack: null,
  owed: [],
  paysBack: null,
  plan: null,
  accountId: 'bank',
  toAccountId: null,
  fee: null,
  categoryId: 'food',
  ruleId: null,
  ...changes,
  ...(changes.amount ? { total: changes.amount } : {}),
});

it('offers the most repeated expenses, never recurring ones or refunds', () => {
  const recent = [
    record({ name: 'Taxi', amount: '400' }),
    record({}),
    record({ name: 'coffee' }),
    record({ name: 'Gym', ruleId: 'rule' }),
    record({ name: 'Refund', amount: '-100' }),
    record({ name: 'Salary', type: 'income' }),
  ];
  expect(usual(recent).map((r) => r.name)).toEqual(['Coffee', 'Taxi']);
});

it('puts the most used categories first, counting subcategories', () => {
  const category = (id: string, records: number, parentId: string | null = null): Category => ({
    id,
    type: 'expense',
    name: id,
    starterKey: null,
    parentId,
    hidden: false,
    records,
  });
  const list = [category('fun', 2), category('food', 1), category('coffee', 3, 'food')];
  expect(mainCategories(list, 'expense').map((c) => c.id)).toEqual(['food', 'fun']);
});
