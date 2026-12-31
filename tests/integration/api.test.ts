import { testApi, testPassword } from '@mullu/api/testing';
import { newId } from '@mullu/core';
import { freshTestDatabase } from '@mullu/db/testing';
import type { Book } from '@mullu/schemas';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let connection: Awaited<ReturnType<typeof freshTestDatabase>>;
let api: ReturnType<typeof testApi>;
type Person = Awaited<ReturnType<typeof api.person>>;
let me: Person;
let people = 0;

beforeAll(async () => {
  connection = await freshTestDatabase();
  api = testApi(connection.db);
});
afterAll(() => connection.close());
beforeEach(async () => {
  me = await api.person(`Person${++people}`);
});

const accountNamed = (book: Book, name: string) => book.accounts.find((a) => a.name === name)!;
const starter = (book: Book, key: string) => book.categories.find((c) => c.starterKey === key)!;
const balances = (book: Book) => Object.fromEntries(book.accounts.map((a) => [a.name, a.balance]));

/** A bank with $100 and a card that owes $20. */
async function withAccounts() {
  await me.book('POST', '/accounts', { id: newId(), name: 'Bank', kind: 'bank', balance: '10000' });
  const card = { id: newId(), name: 'Card', kind: 'card', balance: '2000' };
  const book = await me.book('POST', '/accounts', card);
  const lunch = (changes: object = {}) => ({
    id: newId(),
    type: 'expense',
    amount: '650',
    date: book.today,
    name: '',
    accountId: accountNamed(book, 'Bank').id,
    categoryId: starter(book, 'food').id,
    ...changes,
  });
  return { book, lunch, bank: accountNamed(book, 'Bank').id, card: card.id };
}

describe('signing in', () => {
  it('needs a session for everything but health', async () => {
    expect((await api.send('GET', '/api/health')).status).toBe(200);
    const response = await api.send('GET', '/api/book');
    expect([response.status, await response.json()]).toEqual([401, { code: 'signed-out' }]);
  });
  it('keeps registration closed', async () => {
    const response = await api.send('POST', '/api/auth/sign-up/email', {
      email: 'stranger@example.com',
      password: testPassword,
      name: 'Stranger',
    });
    expect(response.ok).toBe(false);
    expect((await api.signIn('stranger@example.com', testPassword)).status).toBe(401);
  });
  it('slows down someone guessing passwords, and nobody else', async () => {
    const email = `person${people}@example.com`;
    const tries = [];
    for (let i = 0; i < 6; i++) tries.push((await api.signIn(email, 'wrong', '10.9.9.9')).status);
    expect(tries).toEqual([401, 401, 401, 401, 401, 429]);
    expect((await api.signIn(email, testPassword, '10.9.9.8')).status).toBe(200);
  });
  it('gives a cookie that scripts and other sites cannot use', async () => {
    const response = await api.signIn(`person${people}@example.com`, testPassword);
    expect(response.headers.getSetCookie().join()).toMatch(/HttpOnly.*SameSite=Lax/i);
  });
  it('refuses changes sent from another site', async () => {
    const response = await api.send('POST', '/api/records', {}, { origin: 'https://evil.example' });
    expect(response.status).toBe(403);
  });
});

describe('a new budget', () => {
  it('starts with categories in two levels and no money', async () => {
    const book = await me.book();
    expect(book.accounts).toEqual([]);
    expect(starter(book, 'groceries')).toMatchObject({
      name: 'Groceries',
      parentId: starter(book, 'food').id,
      type: 'expense',
    });
    expect(book.month).toEqual({ spending: '0', income: '0' });
  });
});

describe('records', () => {
  it('opening balances are not income, and a card shows what is owed', async () => {
    const { book } = await withAccounts();
    expect(balances(book)).toEqual({ Bank: '10000', Card: '-2000' });
    expect(book.total).toBe('8000');
    expect(book.month).toEqual({ spending: '0', income: '0' });
    expect(book.recent).toEqual([]);
  });

  it('an expense, an income and a transfer with a fee', async () => {
    const { lunch, book, bank, card } = await withAccounts();
    await me.book('POST', '/records', lunch());
    await me.book(
      'POST',
      '/records',
      lunch({ type: 'income', amount: '5000', categoryId: starter(book, 'salary').id }),
    );
    const after = await me.book('POST', '/records', {
      id: newId(),
      type: 'transfer',
      amount: '2000',
      date: book.today,
      name: 'Card payment',
      accountId: bank,
      toAccountId: card,
      fee: { amount: '40', categoryId: starter(book, 'fees').id },
    });
    expect(balances(after)).toEqual({ Bank: String(10000 - 650 + 5000 - 2040), Card: '0' });
    // The transfer itself is not spending. Its fee is.
    expect(after.month).toEqual({ spending: '690', income: '5000' });
    expect(after.recent.map((r) => [r.type, r.amount])).toEqual([
      ['transfer', '2000'],
      ['income', '5000'],
      ['expense', '650'],
    ]);
    expect(after.recent[0]).toMatchObject({ accountId: bank, toAccountId: card });
  });

  it('sending the same record twice saves it once', async () => {
    const { lunch } = await withAccounts();
    const record = lunch();
    await me.book('POST', '/records', record);
    const again = await me.book('POST', '/records', record);
    expect(balances(again).Bank).toBe('9350');
    expect(await me.code('POST', '/records', { ...record, amount: '1' })).toBe('already-used');
  });

  it('goes to the trash and comes back, and the balance follows', async () => {
    const { lunch } = await withAccounts();
    const record = lunch({ name: 'Bakery' });
    await me.book('POST', '/records', record);
    const deleted = await me.book('POST', `/records/${record.id}/delete`);
    expect(balances(deleted).Bank).toBe('10000');
    expect(deleted.trash.map((r) => r.name)).toEqual(['Bakery']);
    const restored = await me.book('POST', `/records/${record.id}/restore`);
    expect(balances(restored).Bank).toBe('9350');
    expect(restored.trash).toEqual([]);
  });

  it('refuses what makes no sense', async () => {
    const { lunch, book, bank } = await withAccounts();
    const salary = starter(book, 'salary').id;
    const code = (changes: object) => me.code('POST', '/records', lunch(changes));
    expect(await code({ amount: '0' })).toBe('invalid');
    expect(await code({ amount: '6.50' })).toBe('invalid');
    expect(await code({ amount: 650 })).toBe('invalid');
    expect(await code({ date: '2999-01-01' })).toBe('future-date');
    expect(await code({ categoryId: salary })).toBe('invalid');
    expect(await code({ categoryId: bank })).toBe('invalid');
    expect(await code({ accountId: salary })).toBe('invalid');
    expect(await code({ categoryId: newId() })).toBe('not-found');
    expect(
      await code({ type: 'transfer', accountId: bank, toAccountId: bank, categoryId: undefined }),
    ).toBe('invalid');
    expect(balances(await me.book()).Bank).toBe('10000');
    expect(api.logs).toEqual([]);
  });
});

describe('categories', () => {
  it('renaming stops following the language, hiding keeps records', async () => {
    const { lunch, book } = await withAccounts();
    const food = starter(book, 'food').id;
    await me.book('POST', '/records', lunch());
    await me.book('PATCH', `/categories/${food}`, { name: 'Eating' });
    const after = await me.book('PATCH', `/categories/${food}`, { hidden: true });
    expect(after.categories.find((c) => c.id === food)).toMatchObject({
      name: 'Eating',
      starterKey: null,
      hidden: true,
      records: 1,
    });
    expect(after.recent[0]!.categoryId).toBe(food);
  });

  it('allows one level of subcategories and no repeated names', async () => {
    const book = await me.book();
    const [food, fun, groceries] = ['food', 'fun', 'groceries'].map((k) => starter(book, k).id);
    const add = (changes: object) => ({
      id: newId(),
      type: 'expense',
      name: 'Pets',
      parentId: null,
      ...changes,
    });
    const pets = add({});
    await me.book('POST', '/categories', pets);
    await me.book('POST', '/categories', pets);
    await me.book('POST', '/categories', add({ parentId: food }));
    const post = (changes: object) => me.code('POST', '/categories', add(changes));
    expect(await post({ name: 'pets' })).toBe('name-taken');
    expect(await post({ parentId: groceries })).toBe('category-depth');
    expect(await post({ parentId: starter(book, 'salary').id })).toBe('invalid');
    // Food has subcategories, so it can't become one.
    expect(await me.code('PATCH', `/categories/${food}`, { parentId: fun })).toBe('category-depth');
    const moved = await me.book('PATCH', `/categories/${pets.id}`, { parentId: fun });
    expect(moved.categories.find((c) => c.id === pets.id)!.parentId).toBe(fun);
  });
});

describe('two people', () => {
  it('never see or change each other’s money', async () => {
    const { lunch, bank, book } = await withAccounts();
    const record = lunch();
    await me.book('POST', '/records', record);
    const food = starter(book, 'food').id;

    const other = await api.person(`Other${people}`);
    expect((await other.book()).accounts).toEqual([]);
    expect((await other.book()).recent).toEqual([]);
    expect(await other.code('POST', `/records/${record.id}/delete`)).toBe('not-found');
    expect(await other.code('PATCH', `/accounts/${bank}`, { name: 'Mine' })).toBe('not-found');
    expect(await other.code('PATCH', `/categories/${food}`, { hidden: true })).toBe('not-found');
    expect(await other.code('POST', '/records', lunch())).toBe('not-found');
    // Not even whether an ID is taken by someone else's record can be used to reach it.
    const own = { id: newId(), name: 'Bank', kind: 'bank', balance: '0' };
    const mine = await other.book('POST', '/accounts', own);
    expect(
      await other.code('POST', '/records', {
        ...lunch({ id: record.id }),
        accountId: own.id,
        categoryId: starter(mine, 'food').id,
      }),
    ).toBe('already-used');
    expect(balances(await me.book())).toEqual({ Bank: '9350', Card: '-2000' });
  });

  it('membership is visible to its owner only', async () => {
    const count = (userId: string) =>
      connection.db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
        return (await tx.execute(sql`select user_id from member`)).rows.map((r) => r.user_id);
      });
    const { rows } = await connection.db.execute(sql`select id from auth."user" limit 1`);
    const id = rows[0]!.id as string;
    expect(await count(id)).toEqual([id]);
    expect(await count('nobody')).toEqual([]);
    expect(await count('')).toEqual([]);
  });
});
