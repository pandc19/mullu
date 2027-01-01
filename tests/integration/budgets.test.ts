import { testApi } from '@mullu/api/testing';
import { newId } from '@mullu/core';
import { freshTestDatabase } from '@mullu/db/testing';
import type { Book, MonthRecords, Spending } from '@mullu/schemas';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let connection: Awaited<ReturnType<typeof freshTestDatabase>>;
let api: ReturnType<typeof testApi>;
let me: Awaited<ReturnType<typeof api.person>>;
let start: Book;
let bank: string;
let people = 0;

const travel = (date: string) => vi.setSystemTime(new Date(`${date}T17:00:00Z`));
const starter = (key: string) => start.categories.find((c) => c.starterKey === key)!.id;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-15T17:00:00Z') });
  connection = await freshTestDatabase();
  api = testApi(connection.db);
});
afterAll(async () => {
  vi.useRealTimers();
  await connection.close();
});
beforeEach(async () => {
  travel('2027-03-15');
  me = await api.person(`Planner${++people}`);
  bank = newId();
  start = await me.book('POST', '/accounts', {
    id: bank,
    name: 'Bank',
    kind: 'bank',
    balance: '1000000',
  });
});

const record = (type: string, amount: string, category: string, date = '2027-03-10') =>
  me.book('POST', '/records', {
    id: newId(),
    type,
    amount,
    date,
    name: '',
    accountId: bank,
    categoryId: starter(category),
  });
const set = (budgets: Record<string, string | null>) =>
  me.book('PUT', '/budgets', {
    budgets: Object.entries(budgets).map(([key, amount]) => ({
      categoryId: starter(key),
      amount,
    })),
  });
const spending = async (month: string, category?: string) =>
  (await (
    await me.call(
      'GET',
      `/spending?month=${month}${category ? `&category=${starter(category)}` : ''}`,
    )
  ).json()) as Spending;
const limits = async (month: string) => (await spending(month)).budget?.limit ?? null;

describe('budgets', () => {
  it('cover a category with its subcategories, and say what is left', async () => {
    await record('expense', '3000', 'groceries');
    await record('expense', '1500', 'food');
    await record('expense', '9900', 'rent');
    const book = await set({ food: '4000', fun: '5000' });
    expect(book.budget).toEqual({ limit: '9000', spent: '4500', left: '4500' });
    const { categories, unbudgeted, total } = await spending('2027-03');
    expect(categories.find((c) => c.id === starter('food'))).toEqual({
      id: starter('food'),
      spent: '4500',
      direct: '1500',
      limit: '4000',
      left: '-500',
    });
    expect(categories.find((c) => c.id === starter('fun'))).toMatchObject({ left: '5000' });
    expect([unbudgeted, total.spending]).toEqual(['9900', '14400']);
  });

  it('change from this month on, and past months keep theirs', async () => {
    await set({ food: '4000' });
    travel('2027-05-02');
    expect((await me.book()).budget?.limit).toBe('4000');
    await set({ food: '6000' });
    expect(await limits('2027-02')).toBeNull();
    expect(await limits('2027-04')).toBe('4000');
    expect(await limits('2027-05')).toBe('6000');
    expect(await limits('2027-06')).toBe('6000');
    // Removed, and then brought back by Undo.
    expect((await set({ food: null })).budget).toBeNull();
    expect(await limits('2027-04')).toBe('4000');
    expect((await set({ food: '4000' })).budget?.limit).toBe('4000');
  });

  it('belong to main spending categories only, and a hidden one does not count', async () => {
    const put = (key: string, amount = '100') =>
      me.code('PUT', '/budgets', { budgets: [{ categoryId: starter(key), amount }] });
    expect(await put('groceries')).toBe('invalid');
    expect(await put('salary')).toBe('invalid');
    expect(await put('food', '0')).toBe('invalid');
    await set({ food: '4000' });
    const hidden = await me.book('PATCH', `/categories/${starter('food')}`, { hidden: true });
    expect(hidden.budget).toBeNull();
  });

  it('are out of reach for anybody else', async () => {
    await set({ food: '4000' });
    const other = await api.person(`Planner${++people}`);
    expect((await other.book()).budget).toBeNull();
    const body = { budgets: [{ categoryId: starter('food'), amount: '1' }] };
    expect(await other.code('PUT', '/budgets', body)).toBe('not-found');
    const address = `/spending?month=2027-03&category=${starter('food')}`;
    expect(await other.code('GET', address)).toBe('not-found');
    expect((await me.book()).budget?.limit).toBe('4000');
  });
});

describe('this month by category', () => {
  it('has main categories only, with what came in apart', async () => {
    await record('expense', '3000', 'groceries');
    await record('income', '9000', 'salary');
    await record('income', '500', 'paidBack');
    await record('income', '700', 'salary', '2027-02-10');
    const { month } = await set({ fun: '5000' });
    const brief = (list: typeof month.spentIn) => list.map((c) => [c.id, c.spent, c.left]);
    expect(brief(month.spentIn)).toEqual([
      [starter('food'), '3000', null],
      [starter('fun'), '0', '5000'],
    ]);
    expect(brief(month.receivedFrom)).toEqual([
      [starter('salary'), '9000', null],
      [starter('paidBack'), '500', null],
    ]);
    expect((await spending('2027-02')).sources).toMatchObject([{ spent: '700' }]);
  });
});

describe('the year', () => {
  it('adds up each month, and says how much was kept', async () => {
    await record('income', '100000', 'salary', '2027-01-31');
    await record('expense', '20000', 'rent', '2027-01-05');
    await record('expense', '5000', 'groceries', '2027-02-05');
    await record('expense', '777', 'groceries', '2026-12-31');
    const { year, first } = await spending('2027-02');
    expect(first).toBe('2026-12');
    expect(year.months).toHaveLength(12);
    expect(year.months.slice(0, 3)).toEqual([
      { month: '2027-01', spending: '20000', income: '100000', saved: '80000' },
      { month: '2027-02', spending: '5000', income: '0', saved: '-5000' },
      { month: '2027-03', spending: '0', income: '0', saved: '0' },
    ]);
    expect(year).toMatchObject({ spending: '25000', income: '100000', saved: '75000', rate: 75 });
    expect((await spending('2026-12')).year).toMatchObject({ spending: '777', rate: null });
  });

  it('can follow one category, with its records', async () => {
    await record('expense', '20000', 'rent');
    await record('expense', '5000', 'groceries');
    await record('expense', '1000', 'food', '2027-02-05');
    const { year, first } = await spending('2027-03', 'food');
    expect(first).toBe('2027-02');
    expect(year.spending).toBe('6000');
    const address = `/records?month=2027-03&category=${starter('food')}`;
    const month = (await (await me.call('GET', address)).json()) as MonthRecords;
    expect(month).toMatchObject({ spending: '5000', records: [{ change: '-5000' }] });
  });

  it('counts only the fee of a transfer', async () => {
    const savings = newId();
    const account = { id: savings, name: 'Safe', kind: 'savings', balance: '0' };
    await me.book('POST', '/accounts', account);
    await me.book('POST', '/records', {
      id: newId(),
      type: 'transfer',
      amount: '10000',
      date: '2027-03-01',
      name: '',
      accountId: bank,
      toAccountId: savings,
      fee: { amount: '40', categoryId: starter('fees') },
    });
    expect((await spending('2027-03')).total).toMatchObject({ spending: '40', income: '0' });
  });
});

describe('the average', () => {
  const brief = async (month: string) => {
    const { averages } = await spending(month);
    return { ...averages, categories: averages.categories.map((c) => ({ ...c })) };
  };

  it('divides by every full month since the first record, used or not', async () => {
    await record('expense', '3000', 'groceries', '2026-11-20');
    await record('expense', '1001', 'food', '2026-12-31');
    await record('expense', '2000', 'fun', '2026-12-01');
    await record('income', '9000', 'salary', '2026-12-01');
    await record('expense', '600', 'food', '2027-01-31');
    await record('expense', '77777', 'food', '2027-03-01');
    expect(await brief('2026-05')).toEqual({
      months: 2,
      spending: '3001',
      income: '4500',
      categories: [
        { id: starter('salary'), total: '9000', average: '4500', used: 1 },
        { id: starter('food'), total: '4001', average: '2001', used: 2 },
        { id: starter('groceries'), total: '3000', average: '1500', used: 1 },
        { id: starter('fun'), total: '2000', average: '1000', used: 1 },
      ],
    });
    // January and February. March is not over.
    expect(await brief('2027-03')).toMatchObject({
      months: 2,
      spending: '300',
      categories: [{ id: starter('food'), total: '600', average: '300', used: 1 }],
    });
  });

  it('is the same seen from one category, and empty without a full month', async () => {
    const none = { months: 0, spending: '0', income: '0', categories: [] };
    expect(await brief('2027-03')).toEqual(none);
    await record('expense', '500', 'food');
    expect(await brief('2027-03')).toEqual(none);
    await record('expense', '900', 'rent', '2027-01-10');
    await record('expense', '400', 'food', '2027-02-10');
    const { averages } = await spending('2027-03', 'food');
    expect(averages.months).toBe(2);
    expect(averages.categories.find((c) => c.id === starter('food'))?.average).toBe('200');
    expect((await spending('2026-12')).averages).toEqual(none);
  });
});

describe('money set aside', () => {
  const account = async (name: string, kind: string, balance = '0') => {
    const id = newId();
    await me.book('POST', '/accounts', { id, name, kind, balance });
    return id;
  };
  const move = (from: string, to: string, amount: string, date = '2027-03-10') =>
    me.book('POST', '/records', {
      id: newId(),
      type: 'transfer',
      amount,
      date,
      name: '',
      accountId: from,
      toAccountId: to,
    });
  const plan = (categoryId: string, amount: string | null) =>
    me.book('PUT', '/budgets', { budgets: [{ categoryId, amount }] });

  it('is filled by what moves there, and is never spending', async () => {
    const [house, loan] = [
      await account('House', 'savings', '5000'),
      await account('Loan', 'loan', '90000'),
    ];
    await plan(house, '40000');
    const book = await plan(loan, '20000');
    expect(book.budget).toBeNull();
    expect(book.aside).toMatchObject({ planned: '60000', moved: '0', missing: '60000' });
    await move(bank, house, '50000');
    await move(house, bank, '1000');
    // A corrected balance is not money that was moved.
    await me.book('POST', `/accounts/${house}/balance`, {
      id: newId(),
      balance: '99900',
      record: true,
    });
    const after = await move(bank, loan, '5000');
    expect(after.month.spending).toBe('0');
    expect(after.aside).toEqual({
      planned: '60000',
      moved: '54000',
      missing: '15000',
      accounts: [
        { id: house, planned: '40000', moved: '49000', missing: '0' },
        { id: loan, planned: '20000', moved: '5000', missing: '15000' },
      ],
    });
    // From this month on, like any budget.
    expect((await spending('2027-02')).aside).toBeNull();
    travel('2027-04-02');
    expect((await me.book()).aside).toMatchObject({ planned: '60000', moved: '0' });
    expect((await plan(loan, null)).aside).toMatchObject({ planned: '40000' });
    expect((await me.book('PATCH', `/accounts/${house}`, { hidden: true })).aside).toBeNull();
  });

  it('comes out of the income with the budgets, and the rest has no plan', async () => {
    const house = await account('House', 'savings');
    await record('income', '100000', 'salary');
    await me.book('POST', '/rules', {
      id: newId(),
      change: newId(),
      repeat: 'month:1',
      auto: false,
      record: {
        id: newId(),
        type: 'income',
        amount: '30000',
        date: '2027-03-20',
        name: 'Rent',
        accountId: bank,
        categoryId: starter('salary'),
      },
    });
    await set({ food: '20000', fun: '5000' });
    await plan(house, '40000');
    await record('expense', '6000', 'fun');
    await record('expense', '3000', 'rent');
    await move(bank, house, '10000');
    const now = await spending('2027-03');
    expect(now.plan).toEqual({
      income: '130000',
      pending: '30000',
      budgets: '25000',
      outside: '4000',
      aside: '40000',
      free: '61000',
    });
    expect(now.saved).toEqual({ total: '91000', moved: '10000', rest: '81000' });
    expect((await spending('2027-02')).plan).toBeNull();
  });

  it('only goes to savings, investments and loans of the same budget', async () => {
    const put = (id: string) =>
      me.code('PUT', '/budgets', { budgets: [{ categoryId: id, amount: '100' }] });
    expect(await put(bank)).toBe('invalid');
    expect(await put(await account('Visa', 'card'))).toBe('invalid');
    const house = await account('House', 'savings');
    const other = await api.person(`Planner${++people}`);
    const body = { budgets: [{ categoryId: house, amount: '100' }] };
    expect(await other.code('PUT', '/budgets', body)).toBe('not-found');
  });
});
