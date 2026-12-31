import { formatMinor, timeline } from '@mullu/core';
import { describe, expect, it } from 'vitest';
import { planBalances, planBudgetImport } from './index.ts';
import type { Plan } from './index.ts';
import { move, record, sampleExport, withManifest } from './testing.ts';

const find = (plan: Plan, id: string) => plan.transactions.find((t) => t.externalIds.includes(id))!;
const rule = (plan: Plan, name: string) => plan.rules.find((r) => r.rule.name === name)!;

describe('plan', () => {
  const plan = planBudgetImport(sampleExport());

  it('has no problems and gives the right balances', () => {
    expect(plan.problems).toEqual([]);
    expect(planBalances(plan).map((b) => [b.name, formatMinor(b.balance)])).toEqual([
      // 1000 + 2000 - 100 - 0.40 - 25 + 5
      ['Bank', '2,879.60'],
      ['Savings', '100.00'],
      // -200 - 34.49 - 10 - 95 internet - 46 subscriptions
      ['Card', '-385.49'],
    ]);
  });
  it('joins both sides of a transfer and its fee', () => {
    expect(find(plan, 't1')).toBe(find(plan, 't2'));
    expect(find(plan, 't1')).toBe(find(plan, 'f1'));
    expect(find(plan, 't1').postings).toHaveLength(3);
  });
  it('sends money that left to an outside person to review', () => {
    expect(find(plan, 't3')).toMatchObject({
      type: 'expense',
      description: 'Raffle',
      postings: [{ accountId: 'mullu:review-out' }, {}],
    });
  });
  it('cleans text, keeps the subcategory and the local day', () => {
    expect(find(plan, 'r1')).toMatchObject({
      description: 'Pizza place',
      tags: ['Delivery'],
      postings: [{ accountId: 'dinner', amount: 3449n }, {}],
    });
    expect(find(plan, 'r3').localDate).toBe('2026-03-01');
  });
  it('rebuilds a recurring payment whose definition was not exported', () => {
    const { rule: net, nameIsGuess } = rule(plan, 'FastNet');
    expect(nameIsGuess).toBe(true);
    expect(
      timeline(net, '2026-05-02').map((e) => [e.dueDate, e.date, e.status, e.amount, e.skipReason]),
    ).toEqual([
      ['2026-01-01', '2026-01-05', 'posted', 3000n, undefined],
      ['2026-02-01', '2026-02-01', 'posted', 3000n, undefined],
      ['2026-03-01', '2026-03-01', 'skipped', 3000n, 'Covered by credit'],
      ['2026-04-01', '2026-04-01', 'posted', 3500n, undefined],
      ['2026-05-01', '2026-05-01', 'pending', 3500n, undefined],
    ]);
  });
  it('imports subscriptions with price changes, gaps and endings', () => {
    expect(
      timeline(rule(plan, 'Films').rule, '2026-05-30').map((e) => [e.status, e.amount]),
    ).toEqual([
      ['posted', 1000n],
      ['posted', 1000n],
      ['skipped', 1000n],
      ['posted', 1200n],
      ['pending', 1200n],
    ]);
    expect(timeline(rule(plan, 'Music (Family)').rule, '2026-12-30')).toHaveLength(2);
  });
});

describe('oddities seen in real exports', () => {
  it('imports a negative expense as a correction', () => {
    const sheets = sampleExport();
    sheets['Records']!.push(record('neg', '2026-03-05', -0.01));
    const plan = planBudgetImport(withManifest(sheets));
    expect(plan.problems).toEqual([]);
    expect(find(plan, 'neg').postings).toEqual([
      { accountId: 'card', amount: 1n },
      { accountId: 'food', amount: -1n },
    ]);
  });
  it('keeps records without an account in the months, outside every balance', () => {
    const sheets = sampleExport();
    const loose = { account_id: null, booking_id: 'old' };
    sheets['Records']!.push(
      record('o1', '2024-08-01', 12.5, loose),
      record('o2', '2024-09-01', 12.5, loose),
      record('o3', '2024-08-03', 700, {
        account_id: null,
        is_income: true,
        category_id: 'salary',
      }),
    );
    const plan = planBudgetImport(withManifest(sheets));
    expect(plan.problems).toEqual([]);
    expect(planBalances(plan)).toEqual(planBalances(planBudgetImport(sampleExport())));
    expect(find(plan, 'o1').postings).toEqual([
      { accountId: 'food', amount: 1250n },
      { accountId: 'system:no-account', amount: -1250n },
    ]);
    expect(plan.rules).toHaveLength(3);
    expect(plan.notes.join('\n')).toContain('3 records from 2024-08-01 to 2024-09-01');
    expect(plan.notes.join('\n')).toContain('1 recurring series');
  });
  it('starts a subscription at its first charge when the listed first bill is later', () => {
    const sheets = sampleExport();
    sheets['SubscriptionModels']![0]!['payment_date_utc'] = '2026-02-06T15:00:00.000Z';
    const plan = planBudgetImport(sheets);
    expect(plan.notes.join()).not.toContain('same period');
    expect(
      timeline(rule(plan, 'Films').rule, '2026-02-28').map((e) => [e.dueDate, e.status]),
    ).toEqual([
      ['2026-01-06', 'posted'],
      ['2026-02-06', 'posted'],
    ]);
  });
});

describe('files it cannot trust', () => {
  const problems = (change: (s: ReturnType<typeof sampleExport>) => void) => {
    const sheets = sampleExport();
    change(sheets);
    return planBudgetImport(sheets).problems.join('\n');
  };
  it('reports them instead of guessing', () => {
    expect(problems((s) => s['Records']!.pop())).toContain('expected 7 rows, found 6');
    expect(
      problems((s) => {
        s['Records']![0]!['account_id'] = 'gone';
      }),
    ).toContain('unknown account');
    expect(
      problems((s) => {
        s['Records']![0]!['original_currency'] = 'EUR';
      }),
    ).toContain('is in EUR');
    expect(
      problems((s) => {
        s['Records']![0]!['ignore'] = true;
      }),
    ).toContain('ignore');
    expect(
      problems((s) => {
        s['AccountTransactions']![1]!['original_amount'] = 99;
      }),
    ).toContain('do not match');
    expect(
      problems((s) => {
        s['Loans'] = [{}];
      }),
    ).toContain('Loans has data');
  });
  it('refuses other formats', () => {
    expect(() => planBudgetImport({})).toThrow('not a Budget app export');
  });
  it('does not guess which of two equal transfers a fee belongs to', () => {
    const sheets = sampleExport();
    sheets['AccountTransactions']!.push(
      move('t4', '2026-03-03', 5),
      move('t5', '2026-03-03', 6),
      move('f2', '2026-03-03', 0.4, { entry_type: 'fee' }),
    );
    const plan = planBudgetImport(withManifest(sheets));
    expect(plan.problems).toEqual([]);
    expect(find(plan, 'f2').externalIds).toEqual(['f2']);
    expect(plan.notes.join()).toContain('could not be matched');
  });
});
