import { describe, expect, it } from 'vitest';
import {
  chargedExpense,
  chargedIncome,
  chargeOf,
  chargesIn,
  sameCharges,
  totalOf,
} from './charges.ts';
import { LedgerError } from './ledger.ts';
import { sum } from './money.ts';

const tax = { categoryId: 'tax', rate: 1500 };
const cost = { categoryId: 'fees', cents: '45' };

describe('charges', () => {
  it('are a part of the amount, rounded to the cent, or what was typed', () => {
    expect(chargeOf(1000n, tax)).toBe(150n);
    expect(chargeOf(999n, tax)).toBe(150n); // 149.85
    expect(chargeOf(903n, tax)).toBe(135n); // 135.45
    expect(chargeOf(910n, tax)).toBe(137n); // 136.5
    expect(chargeOf(999n, cost)).toBe(45n);
    expect(totalOf('expense', 999n, [tax, cost])).toBe(1194n);
    expect(totalOf('income', 999n, [cost])).toBe(954n);
  });

  it('are postings of the same expense, and can be read back from them', () => {
    const postings = chargedExpense('bank', 'subscriptions', 999n, [tax, cost]);
    expect(sum(postings.map((p) => p.amount))).toBe(0n);
    expect(postings.at(-1)).toEqual({ accountId: 'bank', amount: -1194n });
    expect(sameCharges(chargesIn(postings), [cost, tax])).toBe(true);
    expect(sameCharges(chargesIn(postings), [tax])).toBe(false);
  });

  it('are taken from an income, which stays whole in its category', () => {
    const postings = chargedIncome('bank', 'salary', 1000n, [cost]);
    expect(sum(postings.map((p) => p.amount))).toBe(0n);
    expect(postings[0]).toEqual({ accountId: 'salary', amount: -1000n });
    expect(postings.at(-1)).toEqual({ accountId: 'bank', amount: 955n });
    expect(chargesIn(postings)).toEqual([cost]);
    expect(() => chargedIncome('bank', 'salary', 45n, [cost])).toThrow(LedgerError);
  });

  it('leave out a percentage that comes to nothing, and refuse a typed zero', () => {
    expect(chargedExpense('bank', 'other', 1n, [tax])).toHaveLength(2);
    expect(() => chargedExpense('bank', 'other', 100n, [{ categoryId: 'f', cents: '0' }])).toThrow(
      LedgerError,
    );
  });
});
