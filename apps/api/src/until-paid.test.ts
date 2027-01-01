import type { Account, AccountKind, Payment } from '@mullu/schemas';
import { expect, it } from 'vitest';
import { untilPaid } from './until-paid.ts';

const today = '2027-03-10';
const account = (id: string, kind: AccountKind, balance: string, other = {}): Account => ({
  id,
  name: id,
  kind,
  currency: 'USD',
  balance,
  gain: null,
  icon: null,
  color: null,
  image: null,
  hidden: false,
  deleted: false,
  isDefault: false,
  inTotal: kind !== 'investment',
  card: null,
  ...other,
});
const accounts = [
  account('bank', 'bank', '50000'),
  account('card', 'card', '-10000'),
  account('savings', 'savings', '900000'),
  account('loan', 'loan', '-700000'),
  account('closed', 'bank', '3000', { deleted: true }),
  account('apart', 'cash', '4000', { inTotal: false }),
];
const pay = (name: string, day: number, amount: string, other: Partial<Payment> = {}): Payment => ({
  ruleId: name,
  name,
  type: 'expense',
  seq: 1,
  date: `2027-03-${String(day).padStart(2, '0')}`,
  amount,
  total: amount,
  charges: [],
  accountId: 'bank',
  toAccountId: null,
  categoryId: null,
  status: 'pending',
  recordId: null,
  paidBack: null,
  skipReason: null,
  ...other,
});
const salary = (day: number, amount = '120000') => pay('Salary', day, amount, { type: 'income' });
const see = (payments: Payment[], list = accounts) => untilPaid(list, payments, today, 'USD');

it('takes the cards and what comes before the salary from the everyday money', () => {
  const result = see([
    pay('Late', 8, '1000'),
    pay('Internet', 15, '3000', { accountId: 'card', total: '3450' }),
    salary(20),
    pay('Rent', 20, '30000'),
  ]);
  expect(result).toMatchObject({
    payday: { name: 'Salary', date: '2027-03-20' },
    everyday: '50000',
    cards: '-10000',
    left: '35550',
    perDay: '3555',
  });
  expect(result!.payments.map((p) => [p.name, p.change])).toEqual([
    ['Late', '-1000'],
    ['Internet', '-3450'],
  ]);
});

it('counts a transfer only when it leaves or enters that money', () => {
  const to = (name: string, toAccountId: string, other = {}) =>
    pay(name, 12, '2000', { type: 'transfer', toAccountId, ...other });
  const result = see([
    to('Card', 'card'),
    to('Card with a fee', 'card', { total: '2050' }),
    to('Save', 'savings'),
    to('From savings', 'bank', { accountId: 'savings' }),
    pay('Paid from savings', 12, '700', { accountId: 'savings' }),
    salary(20),
  ]);
  expect(result!.payments.map((p) => [p.name, p.change])).toEqual([
    ['Card with a fee', '-50'],
    ['Save', '-2000'],
    ['From savings', '2000'],
  ]);
});

it('waits for the next salary, not for a small income or one that is late', () => {
  const interest = pay('Interest', 12, '500', { type: 'income' });
  const late = see([salary(9), interest, salary(25, '70000')]);
  expect(late!.payday!.date).toBe('2027-03-25');
  expect(late!.payments.map((p) => p.change)).toEqual(['120000', '500']);
});

it('looks a month ahead without a salary, and says when it is not enough', () => {
  const result = see([pay('Rent', 30, '60000')]);
  expect(result).toMatchObject({ payday: null, left: '-20000', perDay: null });
});

it('says nothing when it knows nothing', () => {
  expect(see([])).toBeNull();
  expect(see([salary(20)], [account('savings', 'savings', '100')])).toBeNull();
});
