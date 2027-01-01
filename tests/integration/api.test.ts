import { testApi, testPassword } from '@mullu/api/testing';
import { addMonths, newId } from '@mullu/core';
import { inWorkspace, schema } from '@mullu/db';
import { freshTestDatabase } from '@mullu/db/testing';
import type { Book, History, MonthRecords, SearchResult } from '@mullu/schemas';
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

describe('organizing', () => {
  it('adds up each section, without hidden accounts, and lets an account change section', async () => {
    const { book, bank, card } = await withAccounts();
    expect(book.groups).toEqual({
      everyday: '10000',
      savings: '0',
      cards: '-2000',
      investments: '0',
      loans: '0',
    });
    const saved = await me.book('PATCH', `/accounts/${bank}`, { kind: 'savings' });
    expect(saved.groups).toMatchObject({ everyday: '0', savings: '10000' });
    expect(saved.total).toBe('8000');
    const hidden = await me.book('PATCH', `/accounts/${bank}`, { hidden: true });
    expect(hidden.groups.savings).toBe('0');
    expect(hidden.total).toBe('8000');
    // Money held can't become money owed, nor the other way round.
    expect(await me.code('PATCH', `/accounts/${bank}`, { kind: 'card' })).toBe('invalid');
    expect(await me.code('PATCH', `/accounts/${card}`, { kind: 'cash' })).toBe('invalid');
  });

  it('keeps investments out of the total until the user says otherwise', async () => {
    const { book } = await withAccounts();
    expect(book).toMatchObject({ total: '8000', notInTotal: null });
    const fund = { id: newId(), name: 'Fund', kind: 'investment', balance: '5000' };
    const added = await me.book('POST', '/accounts', fund);
    expect(added).toMatchObject({ total: '8000', notInTotal: '5000' });
    expect(added.groups.investments).toBe('5000');
    const counted = await me.book('PATCH', `/accounts/${fund.id}`, { inTotal: true });
    expect(counted).toMatchObject({ total: '13000', notInTotal: null });
  });

  it('deletes an account without touching its records, and restores it', async () => {
    const { bank, card, lunch } = await withAccounts();
    await me.book('POST', '/records', lunch());
    const path = `/accounts/${bank}`;
    const gone = await me.book('PATCH', path, { deleted: true });
    expect(gone.accounts.find((a) => a.id === bank)).toMatchObject({ hidden: true, deleted: true });
    expect(gone).toMatchObject({ total: '-2000', notInTotal: null });
    expect(gone.groups.everyday).toBe('0');
    expect(gone.month.spending).toBe('650');
    expect(gone.recent).toMatchObject([{ accountId: bank }]);

    // Its name is free, so it can't come back while another has it.
    const other = { id: newId(), name: 'Bank', kind: 'bank', balance: '0' };
    await me.book('POST', '/accounts', other);
    expect(await me.code('PATCH', path, { deleted: false })).toBe('name-taken');
    await me.book('PATCH', `/accounts/${other.id}`, { deleted: true });
    const back = await me.book('PATCH', path, { deleted: false });
    expect(back.total).toBe('7350');
    expect(back.accounts.find((a) => a.id === bank)).toMatchObject({ hidden: false });

    const rival = await api.person(`Rival${++people}`);
    expect(await rival.code('PATCH', `/accounts/${card}`, { deleted: true })).toBe('not-found');
  });

  it('does not delete an account that something uses every month', async () => {
    const { book, bank, card, lunch } = await withAccounts();
    const rule = { id: newId(), change: newId(), repeat: 'month:1', auto: false };
    const record = lunch({ name: 'To card', type: 'transfer', toAccountId: card });
    await me.book('POST', '/rules', { ...rule, record });
    for (const id of [bank, card])
      expect(await me.code('PATCH', `/accounts/${id}`, { deleted: true })).toBe('account-in-use');
    await me.book('POST', `/rules/${rule.id}/stop`, { change: newId() });
    const payer = {
      id: newId(),
      name: 'Alex',
      amount: '600',
      accountId: bank,
      categoryId: starter(book, 'subscriptions').id,
      since: book.today.slice(0, 7),
    };
    await me.book('POST', '/payers', payer);
    expect(await me.code('PATCH', `/accounts/${bank}`, { deleted: true })).toBe('account-in-use');
    await me.book('PATCH', `/payers/${payer.id}`, { removed: true });
    const gone = await me.book('PATCH', `/accounts/${bank}`, { deleted: true });
    expect(gone.accounts.find((a) => a.id === bank)?.deleted).toBe(true);
  });

  it('has at most one default account, and hiding it takes the mark away', async () => {
    const { bank, card } = await withAccounts();
    const usual = (some: Book) => some.accounts.filter((a) => a.isDefault).map((a) => a.id);
    expect(usual(await me.book('PATCH', `/accounts/${bank}`, { isDefault: true }))).toEqual([bank]);
    expect(usual(await me.book('PATCH', `/accounts/${card}`, { isDefault: true }))).toEqual([card]);
    expect(usual(await me.book('PATCH', `/accounts/${card}`, { hidden: true }))).toEqual([]);
  });

  it('lists the records of one month only', async () => {
    const { book, lunch } = await withAccounts();
    const now = book.today.slice(0, 7);
    const deleted = lunch();
    await me.book('POST', '/records', lunch({ date: '2025-03-31', name: 'Old' }));
    await me.book('POST', '/records', lunch({ name: 'New' }));
    await me.book('POST', '/records', deleted);
    await me.book('POST', `/records/${deleted.id}/delete`);
    const month = async (which: string) =>
      (await (await me.call('GET', `/records?month=${which}`)).json()) as MonthRecords;
    expect(await month(now)).toMatchObject({ first: '2025-03', spending: '650', income: '0' });
    expect((await month(now)).records.map((r) => r.name)).toEqual(['New']);
    expect((await month('2025-03')).records.map((r) => r.name)).toEqual(['Old']);
    expect(await month('2025-04')).toMatchObject({ spending: '0', records: [] });
    expect(await me.code('GET', '/records?month=2025-13')).toBe('invalid');
    expect(await me.code('GET', '/records')).toBe('invalid');

    const other = await api.person(`Person${++people}`);
    const theirs = await other.call('GET', `/records?month=${now}`);
    expect(await theirs.json()).toMatchObject({ first: now, records: [] });
  });
});

describe('the records of one account', () => {
  it('include transfers, seen from that account, and what a fee added', async () => {
    const { book, lunch, bank, card } = await withAccounts();
    await me.book('POST', '/records', lunch({ name: 'Lunch' }));
    await me.book('POST', '/records', lunch({ name: 'On the card', accountId: card }));
    await me.book('POST', '/records', {
      id: newId(),
      type: 'transfer',
      amount: '2000',
      date: book.today,
      name: 'Payment',
      accountId: bank,
      toAccountId: card,
      fee: { amount: '40', categoryId: starter(book, 'fees').id },
    });
    const of = async (account: string) => {
      const path = `/records?month=${book.today.slice(0, 7)}&account=${account}`;
      return (await (await me.call('GET', path)).json()) as MonthRecords;
    };
    const fromBank = await of(bank);
    expect(fromBank).toMatchObject({ spending: '2690', income: '0' });
    expect(fromBank.records.map((r) => [r.name, r.change])).toEqual([
      ['Payment', '-2040'],
      ['Lunch', '-650'],
    ]);
    const fromCard = await of(card);
    expect(fromCard).toMatchObject({ spending: '650', income: '2000' });
    expect(fromCard.records.map((r) => [r.name, r.change])).toEqual([
      ['Payment', '2000'],
      ['On the card', '-650'],
    ]);

    const other = await api.person(`Person${++people}`);
    const month = `month=${book.today.slice(0, 7)}`;
    expect(await other.code('GET', `/records?${month}&account=${bank}`)).toBe('not-found');
    expect(await me.code('GET', `/records?${month}&account=x`)).toBe('invalid');
    expect(await me.code('GET', `/records?${month}&account=${starter(book, 'food').id}`)).toBe(
      'invalid',
    );
  });
});

describe('every month', () => {
  const history = async (who: typeof me, query = '') =>
    (await (await who.call('GET', `/history?${query}`)).json()) as History;

  it('comes whole, newest first, skips empty months and goes on where it stopped', async () => {
    const book = await me.book('GET', '/book');
    const [bank, other] = [newId(), newId()];
    for (const [id, name] of [
      [bank, 'History bank'],
      [other, 'History other'],
    ])
      await me.book('POST', '/accounts', { id, name, kind: 'bank', balance: '0' });
    const food = starter(book, 'food').id;
    const workspaceId = book.workspace.id;
    const add = (date: string, amount: bigint, times: number, accountId = bank) =>
      inWorkspace(connection.db, workspaceId, async (tx) => {
        const rows = Array.from({ length: times }, () => ({ id: newId(), workspaceId }));
        await tx
          .insert(schema.transaction)
          .values(
            rows.map((r) => ({ ...r, type: 'expense' as const, localDate: date, description: '' })),
          );
        const line = { workspaceId, currency: 'USD' };
        await tx.insert(schema.posting).values(
          rows.flatMap(({ id: transactionId }) => [
            { ...line, transactionId, accountId: food, amount },
            { ...line, transactionId, accountId, amount: -amount },
          ]),
        );
      });
    await add('2020-05-10', 100n, 35);
    await add('2020-03-10', 10n, 30);
    await add('2020-01-31', 7n, 1);
    await add('2020-04-01', 9n, 1, other);

    const first = await history(me, `account=${bank}`);
    expect(first.months.map((m) => [m.month, m.records.length, m.spending])).toEqual([
      ['2020-05', 35, '3500'],
      ['2020-03', 30, '300'],
    ]);
    const rest = await history(me, `account=${bank}&before=${first.before}`);
    expect(rest.months.map((m) => [m.month, m.spending])).toEqual([['2020-01', '7']]);
    expect(rest.before).toBeNull();

    const everywhere = await history(me, 'before=2020-05');
    expect(everywhere.months.map((m) => [m.month, m.spending])).toEqual([
      ['2020-04', '9'],
      ['2020-03', '300'],
      ['2020-01', '7'],
    ]);
  });

  it('is only for its owner', async () => {
    const { bank: account, lunch } = await withAccounts();
    await me.book('POST', '/records', lunch({ date: '2020-05-10' }));
    const other = await api.person(`Person${++people}`);
    expect(await other.code('GET', `/history?account=${account}`)).toBe('not-found');
    expect((await history(other)).months).toEqual([]);
    expect(await me.code('GET', '/history?before=2020')).toBe('invalid');
  });
});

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
    expect(book.month).toMatchObject({ spending: '0', income: '0' });
  });
});

describe('records', () => {
  it('opening balances are not income, and a card shows what is owed', async () => {
    const { book } = await withAccounts();
    expect(balances(book)).toEqual({ Bank: '10000', Card: '-2000' });
    expect(book.total).toBe('8000');
    expect(book.month).toMatchObject({ spending: '0', income: '0' });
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
    expect(after.month).toMatchObject({ spending: '690', income: '5000' });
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

  it('can be changed and changed back, and every figure follows', async () => {
    const { lunch, book, card } = await withAccounts();
    const record = lunch({ name: 'Bakery' });
    await me.book('POST', '/records', record);
    const path = `/records/${record.id}`;
    const salary = starter(book, 'salary').id;
    const change = { amount: '900', accountId: card, categoryId: starter(book, 'dinner').id };
    const changed = await me.book('PATCH', path, { ...change, name: 'Supper' });
    expect(balances(changed)).toEqual({ Bank: '10000', Card: '-2900' });
    expect(changed.month.spending).toBe('900');
    expect(changed.recent).toMatchObject([{ id: record.id, ...change, name: 'Supper' }]);
    // What is not sent stays.
    const before = { amount: '650', accountId: record.accountId, categoryId: record.categoryId };
    const back = await me.book('PATCH', path, before);
    expect(back.recent).toMatchObject([{ ...before, name: 'Supper', date: book.today }]);
    expect(balances(back)).toEqual({ Bank: '9350', Card: '-2000' });

    expect(await me.code('PATCH', path, { amount: '0' })).toBe('invalid');
    expect(await me.code('PATCH', path, { date: '2999-01-01' })).toBe('future-date');
    expect(await me.code('PATCH', path, { categoryId: salary })).toBe('invalid');
    expect(await me.code('PATCH', path, { accountId: salary })).toBe('invalid');
    expect(await me.code('PATCH', path, { toAccountId: card })).toBe('invalid');
    await me.book('POST', `${path}/delete`);
    expect(await me.code('PATCH', path, { amount: '1' })).toBe('not-found');
  });

  it('an expense takes its charges along, and the tax follows the amount', async () => {
    const { book, lunch, card } = await withAccounts();
    const [tax, fees] = [starter(book, 'digitalTax').id, starter(book, 'fees').id];
    const charges = [
      { categoryId: tax, rate: 1500 },
      { categoryId: fees, cents: '45' },
    ];
    const netflix = lunch({ amount: '999', accountId: card, charges });
    const path = `/records/${netflix.id}`;
    const saved = await me.book('POST', '/records', netflix);
    expect(balances(saved)['Card']).toBe('-3194');
    expect(saved.month.spending).toBe('1194');
    expect(saved.recent).toMatchObject([
      { amount: '999', total: '1194', categoryId: netflix.categoryId, charges },
    ]);
    // Both are in "Bank and taxes".
    expect(saved.month.spentIn.map((c) => c.spent)).toEqual(['999', '195']);

    const cheaper = await me.book('PATCH', path, { amount: '500' });
    expect(cheaper.recent[0]).toMatchObject({ amount: '500', total: '620', charges });
    const without = await me.book('PATCH', path, { charges: [] });
    expect(without.recent[0]).toMatchObject({ amount: '500', total: '500', charges: [] });
    expect(balances(await me.book('PATCH', path, { charges }))['Card']).toBe('-2620');
    expect(balances(await me.book('POST', `${path}/delete`))['Card']).toBe('-2000');
    expect(balances(await me.book('POST', `${path}/restore`))['Card']).toBe('-2620');
  });

  it('an income arrives without what the bank took, which is spending', async () => {
    const { book, lunch } = await withAccounts();
    const [salary, fees] = [starter(book, 'salary').id, starter(book, 'fees').id];
    const charges = [{ categoryId: fees, cents: '2000' }];
    const pay = lunch({ type: 'income', amount: '100000', categoryId: salary, charges });
    const path = `/records/${pay.id}`;
    const saved = await me.book('POST', '/records', pay);
    expect(balances(saved).Bank).toBe('108000');
    expect(saved.month).toMatchObject({ income: '100000', spending: '2000' });
    expect(saved.recent).toMatchObject([
      { type: 'income', amount: '100000', total: '98000', categoryId: salary, charges },
    ]);
    const more = await me.book('PATCH', path, { amount: '110000' });
    expect(more.recent[0]).toMatchObject({ amount: '110000', total: '108000', charges });
    expect(balances(await me.book('PATCH', path, { charges: [] })).Bank).toBe('120000');
    expect(balances(await me.book('PATCH', path, { charges })).Bank).toBe('118000');

    // Nothing would arrive, or it is what others pay for something.
    expect(await me.code('PATCH', path, { amount: '2000' })).toBe('invalid');
    const dinner = lunch({ amount: '3000' });
    await me.book('POST', '/records', dinner);
    expect(await me.code('PATCH', path, { paysBack: dinner.id })).toBe('invalid');
    const part = { ...pay, id: newId(), paysBack: dinner.id };
    expect(await me.code('POST', '/records', part)).toBe('invalid');
    expect(await me.code('POST', '/records', { ...pay, id: newId(), amount: '1500' })).toBe(
      'invalid',
    );
  });

  it('charges go only to spending categories of their owner', async () => {
    const { book, lunch, bank } = await withAccounts();
    const salary = starter(book, 'salary').id;
    const tax = { categoryId: starter(book, 'digitalTax').id, rate: 1500 };
    const other = await api.person(`Person${++people}`);
    const theirs = starter(await other.book(), 'digitalTax').id;
    const send = (changes: object) => me.code('POST', '/records', lunch(changes));
    expect(await send({ charges: [{ ...tax, categoryId: salary }] })).toBe('invalid');
    expect(await send({ charges: [{ ...tax, categoryId: bank }] })).toBe('invalid');
    expect(await send({ charges: [{ ...tax, categoryId: theirs }] })).toBe('not-found');
    expect(await send({ charges: [{ ...tax, rate: 0 }] })).toBe('invalid');
    expect(await send({ charges: [{ ...tax, cents: '5' }] })).toBe('invalid');
    expect((await me.book()).recent).toEqual([]);
  });

  it('what others pay for an expense lowers the spending, and is not income', async () => {
    const { book, lunch, card, bank } = await withAccounts();
    const dinner = lunch({ amount: '3000', accountId: card, name: 'Dinner' });
    await me.book('POST', '/records', dinner);
    const pay = (amount: string, name: string, changes: object = {}) => ({
      ...lunch({ amount, name, accountId: bank }),
      type: 'income',
      paysBack: dinner.id,
      ...changes,
    });
    const alex = pay('1000', 'Alex');
    await me.book('POST', '/records', alex);
    await me.book('POST', '/records', alex); // The answer to the first try was lost.
    const paid = await me.book('POST', '/records', pay('500', 'Sam'));
    expect(paid.month).toMatchObject({ spending: '1500', income: '0' });
    expect(paid.month.spentIn).toMatchObject([{ id: dinner.categoryId, spent: '1500' }]);
    expect(balances(paid)).toEqual({ Bank: '11500', Card: '-5000' });
    const named = (b: Book, name: string) => b.recent.find((r) => r.name === name)!;
    expect(named(paid, 'Dinner').paidBack).toEqual({
      total: '1500',
      from: [
        { name: 'Alex', amount: '1000' },
        { name: 'Sam', amount: '500' },
      ],
    });
    expect(named(paid, 'Alex')).toMatchObject({
      type: 'income',
      amount: '1000',
      paysBack: { id: dinner.id, name: 'Dinner' },
      categoryId: dinner.categoryId,
    });

    // It goes where the expense goes, and can change its amount.
    const fun = starter(book, 'fun').id;
    const moved = await me.book('PATCH', `/records/${dinner.id}`, { categoryId: fun });
    expect(moved.month.spentIn).toMatchObject([{ id: fun, spent: '1500' }]);
    const more = await me.book('PATCH', `/records/${alex.id}`, { amount: '1200' });
    expect(more.month.spending).toBe('1300');
    const gone = await me.book('POST', `/records/${alex.id}/delete`);
    expect(named(gone, 'Dinner').paidBack!.total).toBe('500');

    const repeat = { id: newId(), change: newId(), repeat: 'month:1', auto: true };
    const sam = named(gone, 'Sam').id;
    const again = { ...repeat, name: 'Sam' };
    expect(await me.code('POST', `/records/${sam}/repeat`, again)).toBe('invalid');
    expect(await me.code('POST', '/rules', { ...repeat, record: pay('1', 'Kim') })).toBe('invalid');
    expect(await me.code('PATCH', `/records/${sam}`, { categoryId: fun })).toBe('invalid');
  });

  it('income can be for an expense afterwards, and income again', async () => {
    const { book, lunch } = await withAccounts();
    const income = starter(book, 'paidBack').id;
    const expense = lunch({ amount: '3000' });
    const money = { ...lunch({ amount: '1000', categoryId: income }), type: 'income' };
    await me.book('POST', '/records', expense);
    await me.book('POST', '/records', money);
    const path = `/records/${money.id}`;
    const linked = await me.book('PATCH', path, { paysBack: expense.id });
    expect(linked.month).toMatchObject({ spending: '2000', income: '0' });
    const back = await me.book('PATCH', path, { paysBack: null, categoryId: income });
    expect(back.month).toMatchObject({ spending: '3000', income: '1000' });
    expect(balances(back)['Bank']).toBe(balances(linked)['Bank']);

    const other = await api.person(`Person${++people}`);
    await other.book('POST', '/accounts', { id: newId(), name: 'B', kind: 'bank', balance: '0' });
    const theirs = await other.book();
    const attack = {
      ...money,
      id: newId(),
      accountId: theirs.accounts[0]!.id,
      categoryId: starter(theirs, 'paidBack').id,
      paysBack: expense.id,
    };
    expect(await other.code('POST', '/records', attack)).toBe('not-found');
    expect(await me.code('PATCH', path, { paysBack: money.id })).toBe('invalid');
    expect(await me.code('PATCH', `/records/${expense.id}`, { paysBack: expense.id })).toBe(
      'invalid',
    );
  });

  it('what others pay can be for a whole category, and does not repeat', async () => {
    const { book, lunch, bank } = await withAccounts();
    const [subscriptions, income] = ['subscriptions', 'paidBack'].map((k) => starter(book, k).id);
    for (const name of ['Music', 'Films'])
      await me.book('POST', '/records', lunch({ amount: '1000', name, categoryId: subscriptions }));
    const part = lunch({ type: 'income', amount: '600', name: 'Alex', categoryId: subscriptions });
    const paid = await me.book('POST', '/records', part);
    expect(paid.month).toMatchObject({ spending: '1400', income: '0' });
    expect(paid.month.spentIn).toMatchObject([{ id: subscriptions, spent: '1400' }]);
    expect(paid.recent.find((r) => r.id === part.id)).toMatchObject({
      type: 'income',
      amount: '600',
      paysBack: null,
      categoryId: subscriptions,
    });
    const path = `/records/${part.id}`;
    const asIncome = await me.book('PATCH', path, { paysBack: null, categoryId: income });
    expect(asIncome.month).toMatchObject({ spending: '2000', income: '600' });
    const again = await me.book('PATCH', path, { categoryId: subscriptions });
    expect(again.month.spending).toBe('1400');

    expect(await me.code('PATCH', path, { categoryId: bank })).toBe('invalid');
    const repeat = { id: newId(), change: newId(), repeat: 'month:1', auto: true };
    expect(await me.code('POST', `${path}/repeat`, { ...repeat, name: 'Alex' })).toBe('invalid');
    const record = { ...part, id: newId() };
    expect(await me.code('POST', '/rules', { ...repeat, record })).toBe('invalid');
  });

  it('knows who pays every month, and a month is paid once it has a record', async () => {
    const { book, bank, lunch } = await withAccounts();
    const subscriptions = starter(book, 'subscriptions').id;
    const now = book.today.slice(0, 7);
    const [before, last, next] = [-2, -1, 1].map((n) => addMonths(`${now}-01`, n).slice(0, 7)) as [
      string,
      string,
      string,
    ];
    const alex = {
      id: newId(),
      name: 'Alex',
      amount: '600',
      accountId: bank,
      categoryId: subscriptions,
      since: before,
    };
    const added = await me.book('POST', '/payers', alex);
    expect(added.payers).toMatchObject([
      { name: 'Alex', waiting: [before, last, now], next, lastPaid: null },
    ]);
    // Nothing is recorded until the user says so.
    expect(added.recent).toEqual([]);
    expect((await me.book('POST', '/payers', alex)).payers).toHaveLength(1);

    // Two months on the same day, in any order, and another amount.
    const pays = (month: string, changes: object = {}) =>
      lunch({
        type: 'income',
        name: 'Alex',
        amount: '600',
        categoryId: subscriptions,
        payer: { id: alex.id, month },
        ...changes,
      });
    const first = pays(now);
    await me.book('POST', '/records', first);
    await me.book('POST', '/records', first);
    const two = await me.book('POST', '/records', pays(before, { amount: '500' }));
    expect(two.payers).toMatchObject([{ waiting: [last], lastPaid: book.today }]);
    // Both count this month, when the money came in.
    expect(two.month).toMatchObject({ spending: '-1100', income: '0' });
    expect(await me.code('POST', '/records', pays(now))).toBe('already-recorded');

    // A deleted payment is expected again, and can't come back once there is another.
    const gone = await me.book('POST', `/records/${first.id}/delete`);
    expect(gone.payers[0]!.waiting).toEqual([last, now]);
    await me.book('POST', '/records', pays(now));
    expect(await me.code('POST', `/records/${first.id}/restore`)).toBe('already-recorded');

    const early = await me.book('POST', '/records', pays(next));
    expect(early.payers[0]!.next).toBeNull();
    const tooEarly = addMonths(`${now}-01`, 2).slice(0, 7);
    expect(await me.code('POST', '/records', pays(tooEarly))).toBe('invalid');
    expect(await me.code('POST', '/records', pays(last, { type: 'expense' }))).toBe('invalid');

    const path = `/payers/${alex.id}`;
    const skipped = await me.book('PATCH', path, { skip: last, amount: '700' });
    expect(skipped.payers).toMatchObject([{ amount: '700', waiting: [], skipped: [last] }]);
    expect(await me.code('POST', '/records', pays(last))).toBe('invalid');
    expect((await me.book('PATCH', path, { ask: last })).payers[0]!.waiting).toEqual([last]);

    const removed = await me.book('PATCH', path, { removed: true });
    expect(removed.payers).toEqual([]);
    expect(removed.recent).toHaveLength(3);
    expect(await me.code('POST', '/records', pays(last))).toBe('not-found');
    expect((await me.book('PATCH', path, { removed: false })).payers[0]!.waiting).toEqual([last]);

    const income = starter(book, 'paidBack').id;
    expect(await me.code('PATCH', path, { categoryId: income })).toBe('invalid');
    expect(await me.code('POST', '/payers', { ...alex, id: newId(), since: tooEarly })).toBe(
      'invalid',
    );
  });

  it('keeps the people who pay in their own budget', async () => {
    const { book, bank, lunch } = await withAccounts();
    const since = book.today.slice(0, 7);
    const categoryId = starter(book, 'subscriptions').id;
    const alex = { id: newId(), name: 'Alex', amount: '600', accountId: bank, categoryId, since };
    const record = newId();
    const paid = { record, date: book.today };
    const added = await me.book('POST', '/payers', { ...alex, paid });
    expect(added.payers).toMatchObject([{ waiting: [], lastPaid: book.today }]);
    expect(added.recent).toMatchObject([{ id: record, type: 'income', name: 'Alex' }]);

    const other = await api.person(`Other${++people}`);
    const theirs = await other.book('POST', '/accounts', {
      id: newId(),
      name: 'Bank',
      kind: 'bank',
      balance: '0',
    });
    expect(theirs.payers).toEqual([]);
    expect(await other.code('PATCH', `/payers/${alex.id}`, { removed: true })).toBe('not-found');
    const own = {
      accountId: accountNamed(theirs, 'Bank').id,
      categoryId: starter(theirs, 'subscriptions').id,
    };
    const part = lunch({ type: 'income', ...own, payer: { id: alex.id, month: since } });
    expect(await other.code('POST', '/records', part)).toBe('not-found');
    expect(await other.code('POST', '/payers', { ...alex, id: newId() })).toBe('not-found');
  });

  it('an expense is split, and each part waits until it is paid', async () => {
    const { book, bank, lunch } = await withAccounts();
    const part = (name: string, amount: string) => ({ id: newId(), name, amount });
    const [alex, sam] = [part('Alex', '2000'), part('Sam', '2000')];
    const dinner = lunch({ amount: '6000', name: 'Dinner', shares: [alex, sam] });
    await me.book('POST', '/records', dinner);
    const added = await me.book('POST', '/records', dinner);
    // Nothing moves until they pay.
    expect(added.month.spending).toBe('6000');
    expect(added.recent[0]).toMatchObject({ id: dinner.id, owed: [alex, sam] });
    expect(added.owed).toMatchObject([
      { name: 'Alex', total: '2000', shares: [{ ...alex, expense: { name: 'Dinner' } }] },
      { name: 'Sam', total: '2000' },
    ]);
    expect([...added.people].sort()).toEqual(['Alex', 'Sam']);

    const taxi = lunch({ amount: '1000', name: 'Taxi', shares: [part('alex ', '500')] });
    const two = await me.book('POST', '/records', taxi);
    const owes = (b: Book, name: string) => b.owed.find((d) => d.name === name);
    expect(owes(two, 'Alex')).toMatchObject({ total: '2500' });

    // One payment for both, and a part of the second one still waits.
    const payments = owes(two, 'Alex')!.shares.map((s, i) => ({
      record: newId(),
      share: s.id,
      amount: i ? '100' : s.amount,
    }));
    const body = { date: book.today, accountId: bank, payments };
    const paid = await me.book('POST', '/owed/pay', body);
    expect([two.month.spending, paid.month.spending]).toEqual(['7000', '4900']);
    expect(paid.month.income).toBe('0');
    expect(BigInt(balances(paid)['Bank']!) - BigInt(balances(two)['Bank']!)).toBe(2100n);
    expect(owes(paid, 'Alex') ?? owes(paid, 'alex')).toMatchObject({ total: '400' });
    // Sent again, nothing changes. Another payment for the same part is refused.
    expect((await me.book('POST', '/owed/pay', body)).month.spending).toBe('4900');
    const again = { ...body, payments: [{ ...payments[0]!, record: newId() }] };
    expect(await me.code('POST', '/owed/pay', again)).toBe('already-recorded');

    const undone = await me.book('POST', '/owed/undo', { records: payments.map((p) => p.record) });
    expect(undone.month.spending).toBe('7000');
    expect(owes(undone, 'Alex')).toMatchObject({ total: '2500' });
    expect((await me.book('POST', '/owed/pay', again)).month.spending).toBe('5000');

    const drop = (dropped: boolean) => me.book('POST', '/owed/drop', { shares: [sam.id], dropped });
    const dropped = await drop(true);
    expect([owes(dropped, 'Sam'), dropped.month.spending]).toEqual([undefined, '5000']);
    expect(owes(await drop(false), 'Sam')).toMatchObject({ total: '2000' });

    // In the trash nobody owes it.
    const gone = await me.book('POST', `/records/${dinner.id}/delete`);
    expect(owes(gone, 'Sam')).toBeUndefined();
    const restored = await me.book('POST', `/records/${dinner.id}/restore`);
    expect(owes(restored, 'Sam')).toMatchObject({ total: '2000' });
  });

  it('a split can change, never to more than the expense, and only in its own budget', async () => {
    const { lunch, bank, book } = await withAccounts();
    const dinner = lunch({ amount: '3000', name: 'Dinner' });
    await me.book('POST', '/records', dinner);
    const path = `/records/${dinner.id}/shares`;
    const share = (amount: string, name = 'Alex') => ({ id: newId(), name, amount });
    const first = share('1000');
    await me.book('PUT', path, { shares: [first] });
    const payments = [{ record: newId(), share: first.id, amount: '1000' }];
    await me.book('POST', '/owed/pay', { date: book.today, accountId: bank, payments });
    // What was paid stays, and only the rest can be asked for.
    expect(await me.code('PUT', path, { shares: [share('2001')] })).toBe('invalid');
    const kim = share('2000', 'Kim');
    expect((await me.book('PUT', path, { shares: [kim] })).owed).toMatchObject([
      { name: 'Kim', total: '2000' },
    ]);
    const income = lunch({ type: 'income', shares: [share('1')] });
    expect(await me.code('POST', '/records', income)).toBe('invalid');
    expect(
      await me.code('POST', '/records', lunch({ amount: '100', shares: [share('101')] })),
    ).toBe('invalid');

    const other = await api.person(`Other${++people}`);
    const own = { id: newId(), name: 'B', kind: 'bank', balance: '0' };
    const theirs = await other.book('POST', '/accounts', own);
    expect([theirs.owed, theirs.people]).toEqual([[], []]);
    expect(await other.code('PUT', path, { shares: [] })).toBe('not-found');
    const attack = { shares: [kim.id], dropped: true };
    expect(await other.code('POST', '/owed/drop', attack)).toBe('not-found');
    const steal = [{ record: newId(), share: kim.id, amount: '2000' }];
    expect(
      await other.code('POST', '/owed/pay', {
        date: book.today,
        accountId: own.id,
        payments: steal,
      }),
    ).toBe('not-found');
    expect((await me.book('PUT', path, { shares: [] })).owed).toEqual([]);
  });

  it('a balance fills its savings goals in order, and nothing is recorded', async () => {
    const { book, bank } = await withAccounts();
    const savings = newId();
    const kind = { name: 'Savings', kind: 'savings', balance: '150000' };
    await me.book('POST', '/accounts', { id: savings, ...kind });
    const now = book.today.slice(0, 7);
    const by = addMonths(`${now}-01`, 3).slice(0, 7);
    const trip = { id: newId(), name: 'Trip', target: '100000', accountId: savings, by: null };
    const phone = { ...trip, id: newId(), name: 'Phone', target: '90000', by };
    await me.book('POST', '/goals', trip);
    await me.book('POST', '/goals', trip);
    const two = await me.book('POST', '/goals', phone);
    expect(two.goals).toMatchObject([
      { name: 'Trip', saved: '100000', missing: '0', by: null, monthly: null },
      { name: 'Phone', saved: '50000', missing: '40000', by, monthly: '10000' },
    ]);
    expect(two.recent).toEqual([]);

    // Saving is moving money there.
    const move = { type: 'transfer', amount: '4000', accountId: bank, toAccountId: savings };
    const more = { id: newId(), name: '', date: book.today, ...move };
    expect((await me.book('POST', '/records', more)).goals[1]!.saved).toBe('54000');

    const path = `/goals/${phone.id}`;
    const turned = await me.book('PATCH', path, { first: true, by: null });
    expect(turned.goals).toMatchObject([
      { name: 'Phone', saved: '90000', monthly: null },
      { name: 'Trip', saved: '64000' },
    ]);
    expect(await me.code('PATCH', `/accounts/${savings}`, { deleted: true })).toBe(
      'account-in-use',
    );
    expect((await me.book('PATCH', path, { removed: true })).goals).toMatchObject([
      { name: 'Trip', saved: '100000' },
    ]);
    expect((await me.book('PATCH', path, { removed: false })).goals).toHaveLength(2);

    // Only where money is kept, and in the user's own accounts.
    const send = (body: object) => me.code('POST', '/goals', { ...trip, id: newId(), ...body });
    expect(await send({ accountId: bank })).toBe('invalid');
    expect(await send({ target: '0' })).toBe('invalid');
    expect(await send({ by: addMonths(`${now}-01`, -1).slice(0, 7) })).toBe('invalid');
    const other = await api.person(`Other${++people}`);
    expect((await other.book()).goals).toEqual([]);
    expect(await other.code('PATCH', path, { removed: true })).toBe('not-found');
    expect(await other.code('POST', '/goals', { ...trip, id: newId() })).toBe('not-found');
  });

  it('a transfer changes its accounts, its amount and its fee', async () => {
    const { book, bank, card } = await withAccounts();
    const id = newId();
    const fees = starter(book, 'fees').id;
    const sent = { id, type: 'transfer', amount: '2000', date: book.today, name: '' };
    await me.book('POST', '/records', { ...sent, accountId: bank, toAccountId: card });
    const change = (body: object) => me.book('PATCH', `/records/${id}`, body);
    const withFee = await change({ amount: '1000', fee: { amount: '40', categoryId: fees } });
    expect(balances(withFee)).toEqual({ Bank: '8960', Card: '-1000' });
    expect(withFee.recent[0]).toMatchObject({ amount: '1000', fee: '40', categoryId: fees });
    // The fee stays when only the amount changes.
    expect(balances(await change({ amount: '500' }))).toEqual({ Bank: '9460', Card: '-1500' });
    const turned = await change({ accountId: card, toAccountId: bank, fee: null });
    expect(balances(turned)).toEqual({ Bank: '10500', Card: '-2500' });
    expect(turned.recent[0]).toMatchObject({ fee: null, categoryId: null });
    const refused = (body: object) => me.code('PATCH', `/records/${id}`, body);
    expect(await refused({ accountId: bank })).toBe('invalid');
    expect(await refused({ categoryId: fees })).toBe('invalid');
  });

  it('a correction of a balance is not changed, and neither is a payment of a series', async () => {
    const { lunch, card } = await withAccounts();
    const body = { id: newId(), balance: '2500', record: true };
    await me.book('POST', `/accounts/${card}/balance`, body);
    expect(await me.code('PATCH', `/records/${body.id}`, { amount: '1' })).toBe('invalid');
    const record = lunch({ name: 'Gym' });
    await me.book('POST', '/records', record);
    const repeat = { id: newId(), change: newId(), repeat: 'month:1', auto: true, name: 'Gym' };
    await me.book('POST', `/records/${record.id}/repeat`, repeat);
    expect(await me.code('PATCH', `/records/${record.id}`, { amount: '1' })).toBe('is-recurring');
  });

  it('are found by name, category, account, amount, month or year, without accents', async () => {
    const { lunch, book, bank, card } = await withAccounts();
    const add = (changes: object) => me.book('POST', '/records', lunch(changes));
    const dinner = starter(book, 'dinner').id;
    await add({ name: 'Café Ñandú', date: '2026-03-05', categoryId: dinner });
    await add({ name: 'Carl’s', date: '2025-03-09', amount: '1250', accountId: card });
    await add({ type: 'income', amount: '5000', categoryId: starter(book, 'salary').id });
    const moved = { type: 'transfer', accountId: bank, toAccountId: card, categoryId: undefined };
    await add({ ...moved, date: '2026-04-01' });
    const gone = lunch({ name: 'Cafeteria' });
    await me.book('POST', '/records', gone);
    await me.book('POST', `/records/${gone.id}/delete`);

    const find = async (text: string) => {
      const response = await me.call('GET', `/search?${new URLSearchParams({ text }).toString()}`);
      return (await response.json()) as SearchResult;
    };
    const names = async (text: string) => (await find(text)).records.map((r) => r.name || r.type);
    expect(await names('cafe')).toEqual(['Café Ñandú']);
    expect(await names('NANDU')).toEqual(['Café Ñandú']);
    expect(await names("carl's")).toEqual(['Carl’s']);
    // A main category finds its subcategories, in any language.
    expect(await names('comida')).toEqual(['Café Ñandú', 'Carl’s']);
    expect(await names('cena')).toEqual(['Café Ñandú']);
    expect(await names('12.50')).toEqual(['Carl’s']);
    expect(await names('card food')).toEqual(['Carl’s']);
    expect(await names('marzo')).toEqual(['Café Ñandú', 'Carl’s']);
    expect(await names('march 2025')).toEqual(['Carl’s']);
    expect(await names('transferencia')).toEqual(['transfer']);
    expect(await find('food')).toMatchObject({ count: 2, spending: '1900', income: '0' });
    expect(await find('100%')).toMatchObject({ count: 0, records: [] });
    expect((await me.call('GET', '/search?text=')).status).toBe(400);
    const other = await api.person(`Searcher${people}`);
    const theirs = await other.call('GET', '/search?text=cafe');
    expect(await theirs.json()).toMatchObject({ count: 0, records: [] });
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

describe('correcting a balance', () => {
  const correct = (id: string, balance: string, record: boolean) =>
    me.book('POST', `/accounts/${id}/balance`, { id: newId(), balance, record });

  it('leaves a record that is not spending and can be deleted and restored', async () => {
    const { card } = await withAccounts();
    const after = await correct(card, '2550', true);
    expect(balances(after)).toEqual({ Bank: '10000', Card: '-2550' });
    expect(after.month).toMatchObject({ spending: '0', income: '0' });
    expect(after.recent.map((r) => [r.type, r.amount])).toEqual([['adjustment', '-550']]);
    const path = `/records/${after.recent[0]!.id}`;
    expect(balances(await me.book('POST', `${path}/delete`)).Card).toBe('-2000');
    expect(balances(await me.book('POST', `${path}/restore`)).Card).toBe('-2550');
  });

  it('shows on an investment what it gained, apart from what was put in', async () => {
    const { book, bank } = await withAccounts();
    const fund = { id: newId(), name: 'Fund', kind: 'investment', balance: '1000' };
    await me.book('POST', '/accounts', fund);
    const sent = {
      id: newId(),
      type: 'transfer',
      amount: '500',
      date: book.today,
      name: '',
      accountId: bank,
      toAccountId: fund.id,
    };
    const gain = (some: Book) => accountNamed(some, 'Fund').gain;
    expect(gain(await me.book('POST', '/records', sent))).toBe('0');
    const correct = (balance: string, record: boolean) =>
      me.book('POST', `/accounts/${fund.id}/balance`, { id: newId(), balance, record });
    const lost = await correct('1200', true);
    expect(gain(lost)).toBe('-300');
    expect(accountNamed(lost, 'Bank').gain).toBeNull();
    // Never income or spending.
    expect(lost.month).toEqual(book.month);
    // Taking money out lowers the balance, never the gain.
    const back = { ...sent, id: newId(), accountId: fund.id, toAccountId: bank };
    const less = await me.book('POST', '/records', back);
    expect(accountNamed(less, 'Fund')).toMatchObject({ balance: '700', gain: '-300' });
    // A corrected start is money put in.
    expect(gain(await correct('1300', false))).toBe('-300');
  });

  it('or changes only the balance, on the day the account started', async () => {
    const { bank, card } = await withAccounts();
    await correct(card, '2550', false);
    const after = await correct(bank, '-300', false);
    expect(balances(after)).toEqual({ Bank: '-300', Card: '-2550' });
    expect(after.recent).toEqual([]);
    expect(after.month).toMatchObject({ spending: '0', income: '0' });
  });

  it('works on an account that started empty, and does nothing when it already matches', async () => {
    const { bank } = await withAccounts();
    const id = newId();
    await me.book('POST', '/accounts', { id, name: 'Wallet', kind: 'cash', balance: '0' });
    expect(balances(await correct(id, '700', false)).Wallet).toBe('700');
    expect((await correct(bank, '10000', true)).recent).toEqual([]);
  });

  it('sent twice, it does not swallow what was recorded in between', async () => {
    const { bank, lunch } = await withAccounts();
    const body = { id: newId(), balance: '9000', record: true };
    await me.book('POST', `/accounts/${bank}/balance`, body);
    await me.book('POST', '/records', lunch());
    const again = await me.book('POST', `/accounts/${bank}/balance`, body);
    expect(balances(again).Bank).toBe('8350');
  });

  it('refuses categories and other people’s accounts', async () => {
    const { book, bank } = await withAccounts();
    const body = { id: newId(), balance: '1', record: true };
    const food = starter(book, 'food').id;
    expect(await me.code('POST', `/accounts/${food}/balance`, body)).toBe('invalid');
    const other = await api.person(`Person${++people}`);
    expect(await other.code('POST', `/accounts/${bank}/balance`, body)).toBe('not-found');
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
    expect(await other.code('PATCH', `/records/${record.id}`, { name: 'x' })).toBe('not-found');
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

  it('an account can have a picture that only its workspace can see', async () => {
    const { bank } = await withAccounts();
    const jpeg = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.alloc(200)]);
    const imageOf = (book: Book) => accountNamed(book, 'Bank').image;
    const send = (data: Buffer | string) =>
      me.book('PATCH', `/accounts/${bank}`, { image: Buffer.from(data).toString('base64') });
    const first = imageOf(await send(jpeg))!;
    const answer = await me.call('GET', `/images/${first}`);
    expect(answer.headers.get('content-type')).toBe('image/jpeg');
    expect(answer.headers.get('cache-control')).toContain('private');
    expect(Buffer.from(await answer.arrayBuffer())).toEqual(jpeg);

    const other = await api.person(`Person${++people}`);
    expect(await other.code('GET', `/images/${first}`)).toBe('not-found');
    expect((await api.send('GET', `/api/images/${first}`)).status).toBe(401);

    // A new picture replaces the old one and has its own address.
    const second = imageOf(await send(jpeg));
    expect(second).not.toBe(first);
    expect(await me.code('GET', `/images/${first}`)).toBe('not-found');

    const refused = (data: Buffer | string) =>
      me.code('PATCH', `/accounts/${bank}`, { image: Buffer.from(data).toString('base64') });
    expect(await refused('<svg onload="alert(1)"/>')).toBe('invalid');
    expect(await refused(Buffer.concat([jpeg, Buffer.alloc(40_960)]))).toBe('invalid');
    expect(imageOf(await me.book())).toBe(second);

    const look = { icon: 'house', color: 'blue', image: null };
    const plain = await me.book('PATCH', `/accounts/${bank}`, look);
    expect(accountNamed(plain, 'Bank')).toMatchObject(look);
    expect(await me.code('PATCH', `/accounts/${bank}`, { icon: 'nope' })).toBe('invalid');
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
