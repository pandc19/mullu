import { testApi } from '@mullu/api/testing';
import { newId } from '@mullu/core';
import { inWorkspace } from '@mullu/db';
import { freshTestDatabase } from '@mullu/db/testing';
import {
  historyLines,
  planBudgetImport,
  readAnswers,
  removeHistory,
  reviewRows,
  reviewSheet,
  saveHistory,
} from '@mullu/importer';
import { sampleExport } from '@mullu/importer/testing';
import type { Book, MonthRecords, SearchResult } from '@mullu/schemas';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

let connection: Awaited<ReturnType<typeof freshTestDatabase>>;
let api: ReturnType<typeof testApi>;
let me: Awaited<ReturnType<typeof api.person>>;
let start: Book;
let people = 0;

const plan = planBudgetImport(sampleExport());
const lines = historyLines(plan, '2026');
const answers = (more: Record<string, string> = {}) => {
  const all: Record<string, string> = {
    food: 'Food',
    'Food > Dinner': 'Comida > Cena',
    home: 'By name',
    salary: 'Salary',
    subscription: 'Leave out',
    'To review': 'Other',
    'Transfer fees': 'Bank fees',
    ...more,
  };
  const known = new Map(Object.entries(all).map(([k, v]) => [k.toLowerCase(), v]));
  // As a person does: fill in the file, look at the new rows it shows, and fill those in.
  const fill = (before: Map<string, string>) => {
    const [header, ...rows] = reviewSheet(reviewRows(lines, before)) as string[][];
    return readAnswers(
      rows.map((row) => {
        const filled = Object.fromEntries(header!.map((name, i) => [name, row[i]]));
        const old = String(filled['In the old app']).toLowerCase();
        const answer = filled['Name']
          ? 'Home > Internet and TV'
          : (known.get(old) ?? filled['Goes to']);
        return { ...filled, 'Goes to': answer };
      }),
    );
  };
  return fill(fill(new Map()));
};
const starterOf = (key: string) => start.categories.find((c) => c.starterKey === key)!.id;
const save = (given = answers()) =>
  inWorkspace(connection.db, start.workspace.id, (tx) =>
    saveHistory(tx, start.workspace.id, plan, lines, given),
  );
const balances = (book: Book) => book.accounts.map((a) => [a.name, a.balance]);
const month = async (name: string, account?: string) =>
  (await (
    await me.call('GET', `/records?month=${name}${account ? `&account=${account}` : ''}`)
  ).json()) as MonthRecords;

beforeAll(async () => {
  connection = await freshTestDatabase();
  api = testApi(connection.db);
});
afterAll(() => connection.close());
beforeEach(async () => {
  me = await api.person(`Historian${++people}`);
  for (const [name, kind, balance] of [
    ['bank', 'bank', '123456'],
    ['Savings', 'savings', '5000'],
    ['Card', 'card', '7777'],
  ])
    start = await me.book('POST', '/accounts', { id: newId(), name, kind, balance });
});

it('joins the accounts with the same name and leaves every balance as it was', async () => {
  const done = await save();
  expect(done.transfers).toBe(1);
  expect(done.leftOut).toBe(5);
  const book = await me.book();
  expect(balances(book)).toEqual(balances(start));

  const february = await month('2026-02');
  // Internet, the fee and money that left without a category. Subscriptions were left out.
  expect(february.spending).toBe('5540');
  expect(february.records.find((r) => r.type === 'transfer')).toMatchObject({ amount: '10000' });
  const bank = book.accounts.find((a) => a.name === 'bank')!;
  const january = await month('2026-01', bank.id);
  expect(january.records).toMatchObject([{ type: 'income', change: '200000' }]);
  // The tag and the note.
  const dinner = (await month('2026-01')).records.find((r) => r.name === 'Delivery - Pizza place');
  expect(book.categories.find((c) => c.id === dinner?.categoryId)?.starterKey).toBe('dinner');
});

it('saves once, and can be taken out', async () => {
  const first = await save();
  expect(await save()).toMatchObject({ added: 0, known: first.added });
  const taken = await inWorkspace(connection.db, start.workspace.id, removeHistory);
  expect(taken.changed).toEqual([]);
  const book = await me.book();
  expect(balances(book)).toEqual(balances(start));
  expect(book.recent).toEqual([]);
  expect((await save()).added).toBe(first.added);
});

it('works for an old account that is no longer used', async () => {
  await save(answers({ savings: 'No account' }));
  const book = await me.book();
  expect(balances(book)).toEqual(balances(start));
  expect((await month('2026-02')).records.some((r) => r.type === 'transfer')).toBe(false);
});

it('creates closed accounts, investments and categories when told to, and takes them out', async () => {
  me = await api.person(`Historian${++people}`);
  for (const [name, kind] of [
    ['bank', 'bank'],
    ['Card', 'card'],
  ])
    start = await me.book('POST', '/accounts', { id: newId(), name, kind, balance: '5000' });
  const given = answers({
    savings: 'Closed',
    food: 'Account: Shares',
    salary: 'Account: Fund',
    'Food > Dinner': 'New: Food > Suppers',
  });
  const done = await save(given);
  expect(done.created.toSorted()).toEqual(['Fund', 'Savings', 'Shares', 'Suppers']);

  const book = await me.book();
  const account = (name: string) => book.accounts.find((a) => a.name === name)!;
  expect(balances(book).slice(0, 2)).toEqual(balances(start));
  expect(account('Savings')).toMatchObject({ hidden: true, balance: '0' });
  // It holds what was put in. What only came back can't leave it below nothing.
  expect(account('Shares').kind).toBe('investment');
  const put = lines.filter((l) => l.category.toLowerCase() === 'food');
  expect(put.length).toBeGreaterThan(0);
  expect(account('Shares').balance).toBe(String(put.reduce((sum, l) => sum + l.amount, 0n)));
  expect(account('Shares').hidden).toBe(false);
  expect(account('Fund')).toMatchObject({ balance: '0', hidden: true });
  const january = await month('2026-01');
  expect(january.income).toBe('0');
  const food = book.categories.find((c) => c.starterKey === 'food')!;
  const suppers = book.categories.find((c) => c.name === 'Suppers')!;
  expect(suppers.parentId).toBe(food.id);
  expect(january.records.some((r) => r.categoryId === suppers.id)).toBe(true);

  expect(await save(given)).toMatchObject({ added: 0, created: [] });
  await inWorkspace(connection.db, start.workspace.id, removeHistory);
  const after = await me.book();
  expect(balances(after)).toEqual(balances(start));
  expect(after.categories.some((c) => c.name === 'Suppers')).toBe(false);
});

it('stops when an answer is missing or unknown, and warns about what was typed twice', async () => {
  await expect(save(answers({ food: 'Fod' }))).rejects.toThrow('expense: Food -> Fod');
  await expect(save(new Map())).rejects.toThrow('has no answer');
  await expect(save(answers({ savings: 'Safe' }))).rejects.toThrow(
    /account: Savings -> Safe[^]*nothing goes to yet: Savings$/,
  );
  // An accent on one side only is the same name.
  expect((await save(answers({ savings: 'Sávings' }))).transfers).toBe(1);
  await inWorkspace(connection.db, start.workspace.id, removeHistory);
  const account = start.accounts[0]!.id;
  const categoryId = start.categories.find((c) => c.starterKey === 'dinner')!.id;
  const typed = { type: 'expense', amount: '3449', date: '2026-01-10', name: 'Pizza' };
  await me.book('POST', '/records', { id: newId(), ...typed, accountId: account, categoryId });
  expect((await save()).repeated).toEqual(['2026-01-10 34.49 Pizza']);
});

it('understands the name a starter category had when the review file was filled in', async () => {
  const shared = start.categories.find((c) => c.starterKey === 'paidBack')!.id;
  for (const salary of ['Paid back to me', 'Me devolvieron', 'Paid by others']) {
    await save(answers({ salary }));
    const { categories } = await me.book();
    expect(categories.find((c) => c.id === shared)!.records, salary).toBeGreaterThan(0);
    await inWorkspace(connection.db, start.workspace.id, removeHistory);
  }
});

it('is taken out even when somebody paid for one of its expenses', async () => {
  await save();
  const book = await me.book();
  const accountId = book.accounts[0]!.id;
  const other = starterOf('other');
  const record = { type: 'expense', amount: '500', date: '2026-01-20', accountId };
  await me.book('POST', '/records', { ...record, id: newId(), name: 'Mine', categoryId: other });
  const imported = (await (await me.call('GET', '/search?text=2026')).json()) as SearchResult;
  const expense = imported.records.find((r) => r.type === 'expense' && r.name !== 'Mine')!;
  const part = { ...record, id: newId(), type: 'income', name: 'Alex', categoryId: other };
  await me.book('POST', '/records', { ...part, paysBack: expense.id });
  await inWorkspace(connection.db, start.workspace.id, removeHistory);
  const { recent } = await me.book();
  expect(recent.map((r) => [r.name, r.paysBack])).toEqual(
    expect.arrayContaining([
      ['Alex', null],
      ['Mine', null],
    ]),
  );
});
