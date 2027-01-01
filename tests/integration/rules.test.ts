import { testApi } from '@mullu/api/testing';
import { addDays, addMonths, newId } from '@mullu/core';
import { inWorkspace, schema } from '@mullu/db';
import { freshTestDatabase } from '@mullu/db/testing';
import type { Book, ChangePreview, MonthRecords, RuleDetail, Spending } from '@mullu/schemas';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let connection: Awaited<ReturnType<typeof freshTestDatabase>>;
let api: ReturnType<typeof testApi>;
type Person = Awaited<ReturnType<typeof api.person>>;
let me: Person;
let start: Book;
let bank: string;
let card: string;
let people = 0;

const starter = (key: string) => start.categories.find((c) => c.starterKey === key)!.id;
const balance = (book: Book, id: string) => book.accounts.find((a) => a.id === id)!.balance;

beforeAll(async () => {
  // A fixed day in the middle of a month: "a month ago" is not the same day at the end of one.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-15T17:00:00Z') });
  connection = await freshTestDatabase();
  api = testApi(connection.db);
});
afterAll(async () => {
  vi.useRealTimers();
  await connection.close();
});
beforeEach(async () => {
  me = await api.person(`Payer${++people}`);
  [bank, card] = [newId(), newId()];
  const account = { name: 'Bank', kind: 'bank', balance: '100000' };
  await me.book('POST', '/accounts', { id: bank, ...account });
  start = await me.book('POST', '/accounts', {
    id: card,
    name: 'Card',
    kind: 'card',
    balance: '0',
  });
});

/** Internet, $30 a month from the card. Its first payment was `ago` months before today. */
async function internet(options: { ago?: number; auto?: boolean; changes?: object } = {}) {
  const id = newId();
  const change = newId();
  const record = {
    id: newId(),
    type: 'expense',
    amount: '3000',
    date: addMonths(start.today, -(options.ago ?? 0)),
    name: 'Internet',
    accountId: card,
    categoryId: starter('internet'),
    ...options.changes,
  };
  const book = await me.book('POST', '/rules', {
    id,
    change,
    repeat: 'month:1',
    auto: options.auto ?? false,
    record,
  });
  return { id, change, book, record };
}
const detail = async (id: string) =>
  (await (await me.call('GET', `/rules/${id}`)).json()) as RuleDetail;
const act = (id: string, path: string, body: object = {}, change = newId()) =>
  me.book('POST', `/rules/${id}/${path}`, { change, ...body });
/** Records every payment that is late, so there is a past to work with. */
async function payAll(id: string) {
  for (const p of (await detail(id)).payments)
    if (p.status === 'pending' && p.date <= start.today)
      await act(id, `payments/${p.seq}/record`, { record: newId() });
}
const shape = (rule: RuleDetail) => rule.payments.map((p) => [p.seq, p.date, p.status, p.amount]);

describe('a new recurring payment', () => {
  it('records the first one today and announces the next', async () => {
    const { id, book } = await internet();
    expect(balance(book, card)).toBe('-3000');
    expect(book.recent[0]).toMatchObject({ name: 'Internet', ruleId: id });
    expect(book.rules).toMatchObject([
      { id, name: 'Internet', repeat: 'month:1', stopped: false, next: { seq: 1 } },
    ]);
    expect(book.rules[0]!.next!.date).toBe(addMonths(start.today, 1));
  });

  it('that starts later records nothing yet', async () => {
    const date = addDays(start.today, 10);
    const { id, book } = await internet({ auto: true, changes: { date } });
    expect(balance(book, card)).toBe('0');
    expect(book.upcoming).toMatchObject([{ ruleId: id, seq: 0, date, status: 'pending' }]);
    expect(book.upcomingTotal).toBe('3000');
  });

  it('can move money between accounts, or be income, and neither counts as something to pay', async () => {
    const date = addDays(start.today, 3);
    const move = { type: 'transfer', accountId: bank, toAccountId: card, date };
    const { id } = await internet({ changes: move });
    const income = { type: 'income', accountId: bank, categoryId: starter('salary'), date };
    const { book } = await internet({ changes: income });
    expect(book.upcoming.map((p) => p.type).sort()).toEqual(['income', 'transfer']);
    expect(book.upcomingTotal).toBe('0');
    // Moving money to the card changes nothing, and the salary is what is waited for.
    expect(book.untilPaid).toMatchObject({ payday: { date }, left: '100000', perDay: '33333' });
    const paid = await act(id, 'payments/0/record', { record: newId(), date: start.today });
    expect([balance(paid, bank), balance(paid, card)]).toEqual(['97000', '3000']);
    expect(paid.month.spending).toBe('0');
  });

  it('comes from a saved record, which stays when it is undone', async () => {
    const record = {
      id: newId(),
      type: 'expense',
      amount: '450',
      date: start.today,
      name: '',
      accountId: card,
      categoryId: starter('gym'),
    };
    await me.book('POST', '/records', record);
    const [id, change] = [newId(), newId()];
    const body = { id, change, repeat: 'week:1', auto: true, name: 'Gym' };
    const made = await me.book('POST', `/records/${record.id}/repeat`, body);
    expect(made.recent).toMatchObject([{ id: record.id, ruleId: id }]);
    expect(made.rules).toMatchObject([
      { name: 'Gym', next: { date: addDays(start.today, 7), amount: '450' } },
    ]);
    const twice = { ...body, id: newId() };
    expect(await me.code('POST', `/records/${record.id}/repeat`, twice)).toBe('is-recurring');
    const undone = await act(id, 'undo', {}, change);
    expect(undone.rules).toEqual([]);
    expect(undone.recent).toMatchObject([{ id: record.id, ruleId: null }]);
    expect(balance(undone, card)).toBe('-450');
  });

  it('sent twice is saved once, and undone leaves nothing behind', async () => {
    const { id, change, record } = await internet();
    const body = { id, change, repeat: 'month:1', auto: false, record };
    const again = await me.book('POST', '/rules', body);
    expect(balance(again, card)).toBe('-3000');
    expect(again.rules).toHaveLength(1);
    const undone = await act(id, 'undo', {}, change);
    expect(undone.rules).toEqual([]);
    expect(balance(undone, card)).toBe('0');
  });
});

describe('a credit card', () => {
  const see = (book: Book) => book.accounts.find((a) => a.id === card)!.card;
  const terms = (body: object) =>
    me.book('PUT', `/accounts/${card}/card`, {
      limit: '100000',
      statementDay: 10,
      dueDay: 25,
      ...body,
    });
  const buy = (amount: string, date: string, changes: object = {}) =>
    me.book('POST', '/records', {
      id: newId(),
      type: 'expense',
      amount,
      date,
      name: '',
      accountId: card,
      categoryId: starter('gym'),
      ...changes,
    });

  it('asks for what was owed at the cut-off, less what was paid since', async () => {
    expect(see(start)).toBeNull();
    await buy('3000', '2027-03-10');
    await buy('500', '2027-03-11');
    const set = await terms({});
    expect(see(set)).toEqual({
      limit: '100000',
      available: '96500',
      statementDay: 10,
      dueDay: 25,
      statement: { cut: '2027-03-10', due: '2027-03-25', next: '2027-04-10', toPay: '3000' },
    });
    const transfer = { type: 'transfer', accountId: bank, toAccountId: card };
    const some = await buy('1000', start.today, transfer);
    expect(see(some)).toMatchObject({ available: '97500', statement: { toPay: '2000' } });
    const all = await buy('2400', start.today, transfer);
    expect(see(all)!.statement!.toPay).toBe('0');
  });

  it('counts a starting debt, and can have only a limit or only dates', async () => {
    const correct = { id: newId(), balance: '4000', record: false };
    await me.book('POST', `/accounts/${card}/balance`, correct);
    expect(see(await terms({ limit: null }))).toMatchObject({
      limit: null,
      available: null,
      statement: { toPay: '4000' },
    });
    const limited = see(await terms({ statementDay: null, dueDay: null }));
    expect(limited).toMatchObject({ available: '96000', statement: null });
    const wrong = (id: string, body: object) =>
      me.code('PUT', `/accounts/${id}/card`, { limit: null, statementDay: 1, dueDay: 9, ...body });
    expect(await wrong(card, { dueDay: null })).toBe('invalid');
    expect(await wrong(card, { dueDay: 32 })).toBe('invalid');
    expect(await wrong(bank, {})).toBe('invalid');
    const other = await api.person(`Payer${++people}`);
    const body = { limit: '1', statementDay: null, dueDay: null };
    expect(await other.code('PUT', `/accounts/${card}/card`, body)).toBe('not-found');
  });

  describe('with purchases in installments', () => {
    const plan = (changes: object = {}) => ({
      id: newId(),
      count: 6,
      monthly: '10800',
      first: '2027-03',
      categoryId: starter('fees'),
      ...changes,
    });
    /** What each category counts in a month. */
    const spent = async (month: string) => {
      const answer = await me.call('GET', `/spending?month=${month}`);
      return ((await answer.json()) as Spending).total.spending;
    };
    const at = (day: string) => vi.setSystemTime(new Date(`${day}T17:00:00Z`));
    afterEach(() => at('2027-03-15'));

    it('counts a part each month, and the card asks only for what came', async () => {
      await terms({});
      const installments = plan();
      const made = await buy('60000', '2027-03-08', { name: 'Laptop', installments });
      expect(balance(made, card)).toBe('-60800');
      expect(made.month.spending).toBe('10800');
      expect(see(made)).toMatchObject({ available: '39200', statement: { toPay: '10800' } });
      expect(made.recent).toMatchObject([
        { type: 'installment', name: 'Laptop', amount: '10800', plan: { number: 1, count: 6 } },
        { type: 'expense', name: 'Laptop', amount: '60000', plan: { number: null, count: 6 } },
      ]);
      expect(made.installments).toMatchObject([
        { name: 'Laptop', total: '60000', interest: '4800', done: 1, left: '50000' },
      ]);
      expect(made.installments[0]!.next).toHaveLength(5);
      expect(made.installments[0]!.next[0]).toEqual({ month: '2027-04', amount: '10800' });

      at('2027-05-02');
      // Two requests at once must not count a month twice.
      const [later] = await Promise.all([me.book('GET', '/book'), me.book('GET', '/book')]);
      expect(balance(later, card)).toBe('-62400');
      expect(later.installments[0]).toMatchObject({ done: 3, left: '30000' });
      expect(await spent('2027-04')).toBe('10800');
      expect(see(later)!.statement).toMatchObject({ cut: '2027-04-10', toPay: '21600' });
      at('2027-06-20');
      await me.book('GET', '/book');
      at('2027-08-05');
      const done = await me.book('GET', '/book');
      expect(balance(done, card)).toBe('-64800');
      expect(done.installments[0]).toMatchObject({ done: 6, left: '0', next: [] });
    });

    it('can start the month after, and the money until payday leaves the rest out', async () => {
      const installments = plan({ monthly: null, first: '2027-04' });
      const book = await buy('60000', '2027-03-08', { name: 'Laptop', installments });
      expect([balance(book, card), book.month.spending]).toEqual(['-60000', '0']);
      // Nobody is paid in 31 days, so it looks up to April 15 and only the first one is asked.
      const date = addDays(start.today, 3);
      const { book: waits } = await internet({ changes: { accountId: bank, date } });
      expect(waits.untilPaid).toMatchObject({ cards: '-10000', later: '50000', left: '87000' });
    });

    it('puts several purchases together, changes them and takes them out', async () => {
      const [a, b] = [newId(), newId()];
      await buy('30000', '2027-01-20', { id: a, name: 'Shoes' });
      await buy('20000', '2027-02-10', { id: b, name: 'Dentist', categoryId: starter('health') });
      const body = { ...plan({ monthly: '9000' }), name: 'Two', accountId: card, records: [a, b] };
      const book = await me.book('POST', '/installments', body);
      expect(await me.book('POST', '/installments', body)).toEqual(book);
      expect(book.installments).toMatchObject([{ name: 'Two', total: '50000', interest: '4000' }]);
      expect([await spent('2027-01'), await spent('2027-02')]).toEqual(['0', '0']);
      expect(book.month.spending).toBe('9000');
      const path = `/installments/${body.id}`;
      const less = await me.book('PATCH', path, { count: 5, monthly: null, first: '2027-02' });
      expect(less.installments[0]).toMatchObject({ done: 2, left: '30000', interest: '0' });
      expect([await spent('2027-02'), less.month.spending]).toEqual(['10000', '10000']);

      // Another category moves its parts. What the bank divided can't change.
      const moved = await me.book('PATCH', `/records/${a}`, { categoryId: starter('health') });
      expect(moved.month.spentIn).toHaveLength(1);
      for (const change of [{ amount: '1' }, { accountId: bank }, { date: '2027-03-01' }])
        expect(await me.code('PATCH', `/records/${a}`, change)).toBe('in-installments');
      expect(await me.code('POST', `/records/${a}/delete`)).toBe('in-installments');
      expect(await me.code('PATCH', `/accounts/${card}`, { deleted: true })).toBe('account-in-use');

      const out = await me.book('PATCH', path, { removed: true });
      expect(out.installments).toEqual([]);
      expect([await spent('2027-01'), out.month.spending]).toEqual(['30000', '0']);
      const back = await me.book('PATCH', path, { removed: false });
      expect(back.installments[0]).toMatchObject({ done: 2, left: '30000' });
      expect(back.recent.filter((r) => r.type === 'installment')).toHaveLength(2);
    });

    it('goes to the trash and comes back with its purchase', async () => {
      const [id, installments] = [newId(), plan()];
      await buy('60000', '2027-03-08', { id, name: 'Laptop', installments });
      const gone = await me.book('POST', `/records/${id}/delete`);
      expect([balance(gone, card), gone.month.spending]).toEqual(['0', '0']);
      expect([gone.installments, gone.recent]).toEqual([[], []]);
      expect(gone.trash).toMatchObject([{ id }]);
      const back = await me.book('POST', `/records/${id}/restore`);
      expect([balance(back, card), back.month.spending]).toEqual(['-60800', '10800']);
      const made = back.recent.find((r) => r.type === 'installment')!.id;
      expect(await me.code('PATCH', `/records/${made}`, { amount: '1' })).toBe('not-found');
      expect(await me.code('POST', `/records/${made}/delete`)).toBe('not-found');
    });

    it('is found once by the search, and adds up in its category', async () => {
      await buy('60000', '2027-03-08', { name: 'Laptop', installments: plan() });
      const found = await (await me.call('GET', '/search?text=laptop')).json();
      expect(found).toMatchObject({ count: 1, spending: '60000' });
      const query = `month=2027-03&category=${starter('gym')}`;
      const month = (await (await me.call('GET', `/records?${query}`)).json()) as MonthRecords;
      expect([month.spending, month.records.length]).toEqual(['10000', 2]);
    });

    it('refuses what is not a purchase of the card, and what is somebody else’s', async () => {
      const id = newId();
      await buy('60000', '2027-03-08', { id });
      const body = { ...plan(), name: '', accountId: card, records: [id] };
      const code = (changes: object) =>
        me.code('POST', '/installments', { ...body, id: newId(), ...changes });
      expect(await code({ monthly: '9000' })).toBe('invalid');
      expect(await code({ first: '2027-02' })).toBe('invalid');
      expect(await code({ categoryId: starter('salary') })).toBe('invalid');
      expect(await code({ accountId: bank })).toBe('invalid');
      expect(await code({ records: [newId()] })).toBe('not-found');
      const { record } = await internet();
      expect(await code({ records: [record.id] })).toBe('is-recurring');
      const other = await api.person(`Payer${++people}`);
      expect(await other.code('POST', '/installments', body)).toBe('not-found');
      await me.book('POST', '/installments', body);
      expect(await code({})).toBe('in-installments');
      expect(await other.code('PATCH', `/installments/${body.id}`, { removed: true })).toBe(
        'not-found',
      );
      expect((await other.book('GET', '/book')).installments).toEqual([]);
    });
  });
});

describe('charges that come with each payment', () => {
  const charges = () => [
    { categoryId: starter('digitalTax'), rate: 1500 },
    { categoryId: starter('fees'), cents: '20' },
  ];

  it('are remembered, recorded every month, and follow a new price', async () => {
    const { id, book } = await internet({ changes: { amount: '1000', charges: charges() } });
    expect(balance(book, card)).toBe('-1170');
    expect(book.upcomingTotal).toBe('1170');
    await act(id, 'payments/1/edit', { scope: 'future', amount: '2000' });
    const paid = await act(id, 'payments/1/record', { record: newId(), date: start.today });
    expect(balance(paid, card)).toBe('-3490');
    expect(paid.recent[0]).toMatchObject({ amount: '2000', total: '2320', charges: charges() });
  });

  it('of a transfer are one fee, remembered every month and like in any other transfer', async () => {
    const fee = { categoryId: starter('cardInsurance'), amount: '350' };
    const move = { type: 'transfer', accountId: bank, toAccountId: card, amount: '4000', fee };
    const { id, book, record } = await internet({ auto: true, changes: move });
    expect([balance(book, bank), balance(book, card)]).toEqual(['95650', '4000']);
    const asCharge = [{ categoryId: fee.categoryId, cents: '350' }];
    expect(book.rules[0]!.next).toMatchObject({ type: 'transfer', total: '4350' });
    const paid = await act(id, 'payments/1/record', { record: newId(), date: start.today });
    expect(paid.recent[0]).toMatchObject({ amount: '4000', fee: '350', charges: [] });
    expect([balance(paid, bank), paid.month.spending]).toEqual(['91300', '700']);

    const none = await act(id, 'payments/1/edit', { scope: 'one', charges: [] });
    expect(balance(none, bank)).toBe('91650');
    const edit = (charges: object[]) =>
      me.code('POST', `/rules/${id}/payments/2/edit`, { change: newId(), scope: 'one', charges });
    expect(await edit([...asCharge, ...asCharge])).toBe('invalid');
    expect(await edit([{ categoryId: fee.categoryId, rate: 100 }])).toBe('invalid');

    // The same from a saved transfer.
    const saved = { ...record, id: newId(), name: 'Fund' };
    await me.book('POST', '/records', saved);
    const again = { id: newId(), change: newId(), repeat: 'month:1', auto: false, name: 'Fund' };
    const made = await me.book('POST', `/records/${saved.id}/repeat`, again);
    const next = made.rules.find((r) => r.id === again.id)!.next;
    expect(next).toMatchObject({ amount: '4000', total: '4350', charges: asCharge });
  });

  it('are taken from a salary every month, and never more than it', async () => {
    const charges = [{ categoryId: starter('fees'), cents: '2000' }];
    const salary = { type: 'income', accountId: bank, categoryId: starter('salary'), charges };
    const { id, book } = await internet({ auto: true, changes: { ...salary, amount: '90000' } });
    expect(balance(book, bank)).toBe('188000');
    expect(book.rules[0]!.next).toMatchObject({ amount: '90000', total: '88000', charges });
    const edit = (body: object) =>
      me.code('POST', `/rules/${id}/payments/1/edit`, { change: newId(), ...body });
    expect(await edit({ scope: 'one', amount: '2000' })).toBe('invalid');
    expect(await edit({ scope: 'future', charges: [{ ...charges[0], cents: '90000' }] })).toBe(
      'invalid',
    );
    expect(await me.code('PATCH', `/rules/${id}`, { change: newId(), amount: '500' })).toBe(
      'invalid',
    );
    // A cheaper fee, also in the past.
    const less = [{ ...charges[0], cents: '1500' }];
    const all = await act(id, 'payments/0/edit', { scope: 'all', charges: less });
    expect(balance(all, bank)).toBe('188500');
  });

  it('can be other ones for one payment, or from one on, and undone', async () => {
    const { id } = await internet({ ago: 2, changes: { amount: '1000', charges: charges() } });
    await payAll(id);
    const [tax] = charges();
    const totals = async () => (await detail(id)).payments.slice(0, 4).map((p) => p.total);
    const change = newId();
    const one = { scope: 'one', charges: [tax, { categoryId: starter('fees'), cents: '35' }] };
    expect(balance(await act(id, 'payments/1/edit', one, change), card)).toBe('-3525');
    expect(await totals()).toEqual(['1170', '1185', '1170', '1170']);
    expect(balance(await act(id, 'undo', {}, change), card)).toBe('-3510');
    expect(await totals()).toEqual(['1170', '1170', '1170', '1170']);
    // Undo left the record as it was, charges included.
    const april = (await me.book()).recent[1]!;
    expect(april).toMatchObject({ amount: '1000', charges: charges() });

    await act(id, 'payments/2/edit', { scope: 'future', charges: [] });
    expect(await totals()).toEqual(['1170', '1170', '1000', '1000']);
    const wrong = { change: newId(), scope: 'one', charges: [{ ...tax, categoryId: bank }] };
    expect(await me.code('POST', `/rules/${id}/payments/3/edit`, wrong)).toBe('invalid');
  });

  it('come from the record that starts to repeat', async () => {
    const record = {
      id: newId(),
      type: 'expense',
      amount: '1000',
      date: start.today,
      name: 'Music',
      accountId: card,
      categoryId: starter('subscriptions'),
      charges: charges(),
    };
    await me.book('POST', '/records', record);
    const body = { id: newId(), change: newId(), repeat: 'month:1', auto: true, name: 'Music' };
    const made = await me.book('POST', `/records/${record.id}/repeat`, body);
    expect(made.rules[0]!.next).toMatchObject({ amount: '1000', total: '1170' });
  });
});

describe('a payment that others paid a part of', () => {
  it('says so, and its category takes them along, with Undo too', async () => {
    const { id, record } = await internet();
    const book = await me.book('POST', '/records', {
      ...record,
      id: newId(),
      type: 'income',
      amount: '1000',
      name: 'Alex',
      accountId: bank,
      paysBack: record.id,
    });
    expect(book.month.spending).toBe('2000');
    expect((await detail(id)).payments[0]).toMatchObject({
      recordId: record.id,
      paidBack: { total: '1000' },
    });
    const spent = (b: Book) => b.month.spentIn.map((c) => [c.id, c.spent]);
    const change = newId();
    const edit = { scope: 'one', categoryId: starter('fun') };
    expect(spent(await act(id, 'payments/0/edit', edit, change))).toEqual([
      [starter('fun'), '2000'],
    ]);
    expect(spent(await act(id, 'undo', {}, change))).toEqual([[starter('home'), '2000']]);
  });
});

describe('deleting and restoring one month', () => {
  it('takes the money back, keeps the month in sight, and restores all of it', async () => {
    const { id } = await internet({ ago: 3 });
    await payAll(id);
    const before = shape(await detail(id));
    const deleted = await act(id, 'payments/1/skip', { reason: 'Covered by credit' });
    expect(balance(deleted, card)).toBe('-9000');
    // It is restored from its series, where the whole story is, and not from the trash.
    expect(deleted.trash).toEqual([]);
    expect((await detail(id)).payments[1]).toMatchObject({
      status: 'skipped',
      skipReason: 'Covered by credit',
    });
    const restored = await act(id, 'payments/1/restore');
    expect(balance(restored, card)).toBe('-12000');
    expect(shape(await detail(id))).toEqual(before);
  });
});

describe('changing a payment', () => {
  const preview = async (id: string, seq: number, body: object) =>
    (await (
      await me.call('POST', `/rules/${id}/payments/${seq}/preview`, body)
    ).json()) as ChangePreview;

  it('says what each choice does before doing it', async () => {
    const { id } = await internet({ ago: 3 });
    await payAll(id);
    expect(await preview(id, 2, { amount: '3500' })).toEqual({
      one: { past: 1 },
      future: { past: 2 },
      all: { past: 4 },
    });
    expect(await preview(id, 3, { date: addDays(start.today, 1) })).toMatchObject({
      one: { error: 'future-date' },
    });
    expect(await preview(id, 4, { date: addMonths(start.today, -2) })).toMatchObject({
      future: { error: 'date-too-early' },
    });
    expect(balance(await me.book(), card)).toBe('-12000');
  });

  it.each([
    ['one', ['3000', '3000', '3500', '3000', '3000'], '-12500'],
    ['future', ['3000', '3000', '3500', '3500', '3500'], '-13000'],
    ['all', ['3500', '3500', '3500', '3500', '3500'], '-14000'],
  ])('%s: changes those and no others, and Undo brings all back', async (scope, amounts, owed) => {
    const { id } = await internet({ ago: 3 });
    await payAll(id);
    const before = shape(await detail(id));
    const change = newId();
    const saved = await act(id, 'payments/2/edit', { scope, amount: '3500' }, change);
    expect((await detail(id)).payments.slice(0, 5).map((p) => p.amount)).toEqual(amounts);
    expect(balance(saved, card)).toBe(owed);
    const undone = await act(id, 'undo', {}, change);
    expect(balance(undone, card)).toBe('-12000');
    expect(shape(await detail(id))).toEqual(before);
    expect(await me.code('POST', `/rules/${id}/undo`, { change })).toBe('undo-late');
  });

  it('can move past payments to another account and category', async () => {
    const { id } = await internet({ ago: 1 });
    await payAll(id);
    const body = { scope: 'all', accountId: bank, categoryId: starter('phone') };
    const saved = await act(id, 'payments/0/edit', body);
    expect([balance(saved, bank), balance(saved, card)]).toEqual(['94000', '0']);
    expect(saved.recent.every((r) => r.categoryId === starter('phone'))).toBe(true);
    const wrong = { change: newId(), scope: 'all', categoryId: starter('salary') };
    expect(await me.code('POST', `/rules/${id}/payments/0/edit`, wrong)).toBe('invalid');
  });

  it('records this month’s bill with its own amount and leaves the rest alone', async () => {
    const { id } = await internet({ ago: 1 });
    const paid = await act(id, 'payments/1/record', { record: newId(), amount: '3310' });
    expect(balance(paid, card)).toBe('-6310');
    expect(paid.rules[0]!.next!.amount).toBe('3000');
    const again = { change: newId(), record: newId() };
    expect(await me.code('POST', `/rules/${id}/payments/1/record`, again)).toBe('already-recorded');
  });

  it('changes how often it repeats from the next payment on', async () => {
    const { id } = await internet({ ago: 2 });
    await payAll(id);
    await me.book('PATCH', `/rules/${id}`, { change: newId(), repeat: 'year:1', name: 'Fiber' });
    const { payments, name, repeat } = await detail(id);
    expect([name, repeat]).toEqual(['Fiber', 'year:1']);
    expect(payments.map((p) => p.date)).toEqual([
      '2027-01-15',
      '2027-02-15',
      '2027-03-15',
      '2027-04-15',
      '2028-04-15',
    ]);
    expect((await me.book()).recent.every((r) => r.name === 'Internet')).toBe(true);
  });
});

describe('stopping', () => {
  it('keeps the past, and starts again without charging the time in between', async () => {
    const { id } = await internet({ ago: 2 });
    await act(id, 'payments/1/record', { record: newId() });
    const stopped = await act(id, 'stop');
    expect(stopped.rules).toMatchObject([{ stopped: true, next: null }]);
    expect(balance(stopped, card)).toBe('-6000');
    expect((await detail(id)).payments).toHaveLength(2);
    const again = await act(id, 'resume');
    expect(again.rules).toMatchObject([{ stopped: false, next: { seq: 2, date: start.today } }]);
  });
});

describe('editing the whole series', () => {
  it('gives it another date and amount from the next payment on', async () => {
    const { id } = await internet({ ago: 2 });
    await payAll(id);
    const before = shape(await detail(id));
    const change = newId();
    const body = { change, amount: '3500', date: '2027-04-20' };
    const saved = await me.book('PATCH', `/rules/${id}`, body);
    expect(balance(saved, card)).toBe('-9000');
    expect(shape(await detail(id)).map(([, date, , amount]) => [date, amount])).toEqual([
      ['2027-01-15', '3000'],
      ['2027-02-15', '3000'],
      ['2027-03-15', '3000'],
      ['2027-04-20', '3500'],
      ['2027-05-20', '3500'],
      ['2027-06-20', '3500'],
    ]);
    const early = { change: newId(), date: '2027-03-15' };
    expect(await me.code('PATCH', `/rules/${id}`, early)).toBe('date-too-early');
    await act(id, 'undo', {}, change);
    expect(shape(await detail(id))).toEqual(before);
  });
});

describe('deleting the whole series', () => {
  it('leaves its records as ordinary ones, and Undo joins them again', async () => {
    const { id, record } = await internet({ ago: 2, auto: true });
    await payAll(id);
    await act(id, 'payments/1/skip');
    const before = shape(await detail(id));
    const change = newId();
    const deleted = await act(id, 'delete', {}, change);
    expect([deleted.rules, deleted.upcoming]).toEqual([[], []]);
    expect(balance(deleted, card)).toBe('-6000');
    expect(deleted.recent).toHaveLength(2);
    expect(deleted.recent.every((r) => r.name === 'Internet' && r.ruleId === null)).toBe(true);
    // The month that was deleted before can still be restored, now from the trash.
    expect(deleted.trash).toHaveLength(1);
    expect(await me.code('GET', `/rules/${id}`)).toBe('not-found');
    expect((await act(id, 'delete', {}, change)).rules).toEqual([]);

    const back = await act(id, 'undo', {}, change);
    expect(back.trash).toEqual([]);
    expect(shape(await detail(id))).toEqual(before);

    // An ordinary record can be deleted, and start a new series. Then there is no way back.
    const again = newId();
    await act(id, 'delete', {}, again);
    const body = { id: newId(), change: newId(), repeat: 'month:1', auto: false, name: 'Internet' };
    await me.book('POST', `/records/${record.id}/repeat`, body);
    expect(await me.code('POST', `/rules/${id}/undo`, { change: again })).toBe('undo-late');
  });
});

describe('payments that record themselves', () => {
  /** Moves the series back in time, as if the app had not been opened since. */
  const openedLater = (id: string, days: number) =>
    inWorkspace(connection.db, start.workspace.id, async (tx) => {
      const { ruleVersion, recurringRule } = schema;
      await tx
        .update(ruleVersion)
        .set({ anchor: addDays(start.today, 7 - days) })
        .where(eq(ruleVersion.ruleId, id));
      await tx
        .update(recurringRule)
        .set({ autoFrom: addDays(start.today, -days) })
        .where(eq(recurringRule.id, id));
    });
  const weekly = async () => {
    const id = newId();
    const record = {
      id: newId(),
      type: 'expense',
      amount: '500',
      date: addDays(start.today, 7),
      name: 'Class',
      accountId: card,
      categoryId: starter('classes'),
    };
    const body = { id, change: newId(), repeat: 'week:1', auto: true, record };
    await me.book('POST', '/rules', body);
    return id;
  };

  it('catch up when the app is opened, once, even from two phones at the same time', async () => {
    const id = await weekly();
    await openedLater(id, 21);
    const books = await Promise.all([me.book(), me.book(), me.book()]);
    expect(books.map((b) => balance(b, card))).toEqual(['-1500', '-1500', '-1500']);
    expect((await me.book()).recent).toHaveLength(3);
  });

  it('do not fill in what was missed before that was chosen', async () => {
    const { id } = await internet({ ago: 3 });
    const saved = await me.book('PATCH', `/rules/${id}`, { change: newId(), auto: true });
    expect(balance(saved, card)).toBe('-6000'); // The first one and today's.
    expect(saved.upcoming.filter((p) => p.date < start.today)).toHaveLength(2);
  });

  it('stay deleted once deleted', async () => {
    const { id } = await internet({ ago: 1, auto: true });
    await act(id, 'payments/1/skip');
    expect(balance(await me.book(), card)).toBe('-3000');
  });
});

it('nobody else can see or change them', async () => {
  const { id } = await internet();
  const other = await api.person(`Payer${++people}`);
  expect(await other.code('GET', `/rules/${id}`)).toBe('not-found');
  for (const path of ['stop', 'resume', 'delete', 'undo', 'payments/0/skip'])
    expect(await other.code('POST', `/rules/${id}/${path}`, { change: newId() })).toBe('not-found');
  expect((await other.book()).rules).toEqual([]);
});
