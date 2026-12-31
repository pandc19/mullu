import { describe, expect, it } from 'vitest';
import type { Rule } from './index.ts';
import {
  createRule,
  edit,
  markPosted,
  occurrenceAt,
  restore,
  resume,
  skip,
  stop,
  timeline,
} from './index.ts';

const internet = (extra: Partial<Parameters<typeof createRule>[0]> = {}) =>
  createRule({
    id: 'r',
    name: 'Internet',
    firstDate: '2026-01-15',
    unit: 'month',
    amount: 3000n,
    accountId: 'card',
    categoryId: 'home',
    ...extra,
  });
/** January to March recorded, the rest pending. */
const running = () => [0, 1, 2].reduce((rule, seq) => markPosted(rule, seq, `t${seq}`), internet());
const dates = (rule: Rule, until: string) => timeline(rule, until).map((e) => e.date);
const amounts = (rule: Rule, until: string) => timeline(rule, until).map((e) => e.amount);

describe('schedule', () => {
  it('uses the last day of short months and returns to the 31st', () => {
    expect(dates(internet({ firstDate: '2026-01-31' }), '2026-05-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });
  it('keeps the 31st when the price changes in February', () => {
    const { rule } = edit(internet({ firstDate: '2026-01-31' }), 1, 'future', { amount: 3500n });
    expect(dates(rule, '2026-03-31')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });
  it('handles two-week and yearly payments', () => {
    expect(dates(internet({ unit: 'week', every: 2 }), '2026-02-12')).toEqual([
      '2026-01-15',
      '2026-01-29',
      '2026-02-12',
    ]);
    expect(dates(internet({ unit: 'year', firstDate: '2024-02-29' }), '2028-03-01')).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
  });
  it('ends installments after the last payment', () => {
    const rule = internet({ count: 3 });
    expect(dates(rule, '2030-01-01')).toHaveLength(3);
    expect(() => occurrenceAt(rule, 3)).toThrow();
  });
});

describe('stopping a payment', () => {
  it('keeps past records with their name, category and amount', () => {
    const stopped = stop(running(), 3);
    expect(timeline(stopped, '2026-12-31')).toMatchObject([
      { name: 'Internet', categoryId: 'home', amount: 3000n, transactionId: 't0' },
      { name: 'Internet', transactionId: 't1' },
      { name: 'Internet', transactionId: 't2' },
    ]);
  });
  it('never hides a record that was already made', () => {
    expect(dates(stop(running(), 1), '2026-12-31')).toHaveLength(3);
  });
  it('can resume later without charging the stopped months', () => {
    const rule = resume(stop(running(), 3), 6);
    expect(dates(rule, '2026-08-31')).toEqual([
      '2026-01-15',
      '2026-02-15',
      '2026-03-15',
      '2026-07-15',
      '2026-08-15',
    ]);
    expect(resume(stop(running(), 3), 3).pauses).toEqual([]);
    expect(() => resume(running(), 3)).toThrow('not stopped');
  });
});

describe('deleting a month by mistake', () => {
  it('brings back the same record', () => {
    const removed = skip(running(), 1);
    expect(removed.voidTransactionId).toBe('t1');
    expect(occurrenceAt(removed.rule, 1).status).toBe('skipped');
    const back = restore(removed.rule, 1);
    expect(back.unvoidTransactionId).toBe('t1');
    expect(back.rule).toEqual(running());
  });
  it('skips a month with a reason and restores it as pending', () => {
    const { rule } = skip(running(), 3, 'Covered by credit');
    expect(occurrenceAt(rule, 3)).toMatchObject({
      status: 'skipped',
      skipReason: 'Covered by credit',
    });
    expect(() => markPosted(rule, 3, 't3')).toThrow('Restore');
    expect(occurrenceAt(restore(rule, 3).rule, 3).status).toBe('pending');
  });
});

describe('editing', () => {
  it('changes only one month', () => {
    const { rule, transactionUpdates } = edit(running(), 3, 'one', {
      amount: 100n,
      dueDate: '2026-04-18',
    });
    expect(amounts(rule, '2026-05-31')).toEqual([3000n, 3000n, 3000n, 100n, 3000n]);
    expect(occurrenceAt(rule, 3)).toMatchObject({ dueDate: '2026-04-15', date: '2026-04-18' });
    expect(transactionUpdates).toEqual([]);
  });
  it('changes this and future ones without touching the past', () => {
    const { rule, transactionUpdates } = edit(running(), 3, 'future', { amount: 3500n });
    expect(amounts(rule, '2026-05-31')).toEqual([3000n, 3000n, 3000n, 3500n, 3500n]);
    expect(transactionUpdates).toEqual([]);
  });
  it('changes all, previews past records and protects reconciled ones', () => {
    const rule = running();
    rule.occurrences[0]!.reconciled = true;
    const result = edit(rule, 3, 'all', { categoryId: 'work' });
    expect(result.transactionUpdates).toEqual([
      { seq: 1, transactionId: 't1', categoryId: 'work' },
      { seq: 2, transactionId: 't2', categoryId: 'work' },
    ]);
    expect(result.protectedSeqs).toEqual([0]);
    expect(
      edit(rule, 3, 'all', { categoryId: 'work' }, { includeReconciled: true }).transactionUpdates,
    ).toHaveLength(3);
  });
  it('moves the date and keeps a later skipped month skipped', () => {
    const skipped = skip(running(), 5, 'Holiday').rule;
    const { rule } = edit(skipped, 3, 'future', { dueDate: '2026-04-20' });
    expect(dates(rule, '2026-06-30')).toEqual([
      '2026-01-15',
      '2026-02-15',
      '2026-03-15',
      '2026-04-20',
      '2026-05-20',
      '2026-06-20',
    ]);
    expect(occurrenceAt(rule, 5)).toMatchObject({ status: 'skipped', dueDate: '2026-06-20' });
  });
  it('moves every date, across price changes', () => {
    const priced = edit(running(), 3, 'future', { amount: 3500n }).rule;
    const { rule, transactionUpdates } = edit(priced, 4, 'all', { dueDate: '2026-05-01' });
    expect(dates(rule, '2026-05-31')).toEqual([
      '2026-01-01',
      '2026-02-01',
      '2026-03-01',
      '2026-04-01',
      '2026-05-01',
    ]);
    expect(amounts(rule, '2026-05-31').at(-1)).toBe(3500n);
    expect(transactionUpdates.map((u) => u.date)).toEqual([
      '2026-01-01',
      '2026-02-01',
      '2026-03-01',
    ]);
  });
  it('refuses a date before the previous payment', () => {
    expect(() => edit(running(), 3, 'future', { dueDate: '2026-03-10' })).toThrow(
      'previous payment',
    );
  });
  it('keeps a one-off change when later months are edited, except on the edited month', () => {
    const oneOff = edit(running(), 5, 'one', { amount: 1n }).rule;
    expect(occurrenceAt(edit(oneOff, 3, 'future', { amount: 3500n }).rule, 5).amount).toBe(1n);
    expect(occurrenceAt(edit(oneOff, 5, 'future', { amount: 3500n }).rule, 5).amount).toBe(3500n);
  });
  it('changes how often it repeats and reports what is cleared', () => {
    const skipped = skip(running(), 5).rule;
    const { rule, clearedSeqs } = edit(skipped, 3, 'future', {
      repeat: { unit: 'month', every: 3 },
    });
    expect(dates(rule, '2026-10-31')).toEqual([
      '2026-01-15',
      '2026-02-15',
      '2026-03-15',
      '2026-04-15',
      '2026-07-15',
      '2026-10-15',
    ]);
    expect(clearedSeqs).toEqual([5]);
    expect(() => edit(skipped, 3, 'all', { repeat: { unit: 'week', every: 1 } })).toThrow('future');
  });
  it('does not modify the original rule', () => {
    const rule = running();
    const copy = structuredClone(rule);
    edit(rule, 1, 'all', { amount: 1n, dueDate: '2026-02-03' });
    skip(rule, 1);
    stop(rule, 1);
    expect(rule).toEqual(copy);
  });
});

it('gives errors a code, so the interface can say them in the user’s language', () => {
  const rule = createRule({
    id: 'r',
    name: 'Gym',
    firstDate: '2026-01-10',
    unit: 'month',
    amount: 100n,
    accountId: 'a',
    categoryId: 'c',
  });
  expect(() => edit(rule, 1, 'future', { amount: 0n })).toThrow(
    expect.objectContaining({ code: 'bad-amount' }),
  );
});
