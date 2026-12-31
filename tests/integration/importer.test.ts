import { readMonth } from '@mullu/api/testing';
import { formatMinor } from '@mullu/core';
import { accountBalances, inWorkspace, monthlyTotals, schema } from '@mullu/db';
import { freshTestDatabase, newWorkspace } from '@mullu/db/testing';
import { planBudgetImport, savePlan } from '@mullu/importer';
import type { Plan } from '@mullu/importer';
import { record, sampleExport, withManifest } from '@mullu/importer/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('save', () => {
  let connection: Awaited<ReturnType<typeof freshTestDatabase>>;
  beforeAll(async () => {
    connection = await freshTestDatabase();
  });
  afterAll(() => connection.close());

  it('saves once, adds only what is new, and reports later edits', async () => {
    const { db } = connection;
    const ws = await newWorkspace(db);
    const save = (plan: Plan) => inWorkspace(db, ws, (tx) => savePlan(tx, ws, plan));
    const read = () =>
      inWorkspace(db, ws, async (tx) => ({
        balances: (await accountBalances(tx)).map((b) => [b.name, formatMinor(b.balance)]),
        transactions: (await tx.select().from(schema.transaction)).length,
        months: await monthlyTotals(tx),
      }));

    const plan = planBudgetImport(sampleExport());
    const first = await save(plan);
    expect(first.added).toMatchObject({ transactions: plan.transactions.length, rules: 3 });
    const saved = await read();
    expect(saved.balances).toEqual([
      ['Bank', '2,879.60'],
      ['Card', '-385.49'],
      ['Savings', '100.00'],
    ]);
    expect(saved.months.find((m) => m.month === '2026-02')).toEqual({
      month: '2026-02',
      income: 0n,
      spending: 7240n,
    });

    const second = await save(planBudgetImport(sampleExport()));
    expect(second).toEqual({
      added: { accounts: 0, transactions: 0, rules: 0, occurrences: 0 },
      changed: [],
    });
    expect(await read()).toEqual(saved);

    const newer = sampleExport();
    newer['Records']!.push(record('r9', '2026-04-09', 1));
    newer['Records']![0]!['original_amount'] = 99;
    const third = await save(planBudgetImport(withManifest(newer)));
    expect(third.added.transactions).toBe(1);
    expect(third.changed).toEqual(['2026-01-10 Pizza place']);
  });

  it('shows records that never had an account with their amount', async () => {
    const { db } = connection;
    const ws = await newWorkspace(db);
    const sheets = sampleExport();
    sheets['Records']!.push(
      record('o1', '2024-08-01', 12.5, { account_id: null }),
      record('o2', '2024-08-03', 700, {
        account_id: null,
        is_income: true,
        category_id: 'salary',
      }),
    );
    const month = await inWorkspace(db, ws, async (tx) => {
      await savePlan(tx, ws, planBudgetImport(withManifest(sheets)));
      return readMonth(tx, '2024-08');
    });
    expect(month).toMatchObject({ first: '2024-08', income: '70000', spending: '1250' });
    expect(month.records.map((r) => [r.type, r.amount, r.accountId])).toEqual([
      ['income', '70000', null],
      ['expense', '1250', null],
    ]);
  });

  it('saves nothing when the file has problems', async () => {
    const ws = await newWorkspace(connection.db);
    const sheets = sampleExport();
    sheets['Records']!.pop();
    await expect(
      inWorkspace(connection.db, ws, (tx) => savePlan(tx, ws, planBudgetImport(sheets))),
    ).rejects.toThrow('nothing was saved');
  });
});
