import { describe, expect, it } from 'vitest';
import {
  adjustment,
  balanced,
  balances,
  expense,
  formatMinor,
  income,
  localDate,
  minorFromNumber,
  transfer,
} from './index.ts';

describe('money', () => {
  it('converts spreadsheet numbers without float errors', () => {
    expect(minorFromNumber(34.48999999999999)).toBe(3449n);
    expect(minorFromNumber(0.15)).toBe(15n);
    expect(minorFromNumber(1.005e3)).toBe(100500n);
    expect(() => minorFromNumber(1.234)).toThrow('two decimals');
    expect(() => minorFromNumber(NaN)).toThrow();
  });
  it('formats cents', () => {
    expect(formatMinor(123456789n)).toBe('1,234,567.89');
    expect(formatMinor(-5n)).toBe('-0.05');
    expect(formatMinor(100000n)).toBe('1,000.00');
  });
});

it('keeps the local day of an evening purchase', () => {
  expect(localDate(new Date('2026-03-02T02:30:00Z'), 'America/Guayaquil')).toBe('2026-03-01');
});

describe('ledger', () => {
  it('splits a dinner with a friend, and repayment is not income', () => {
    const dinner = expense('card', [
      { accountId: 'food', amount: 2000n },
      { accountId: 'friend', amount: 500n },
    ]);
    const repaid = transfer('friend', 'bank', 500n);
    expect(balances([{ postings: dinner }, { postings: repaid }])).toEqual(
      new Map([
        ['food', 2000n],
        ['friend', 0n],
        ['card', -2500n],
        ['bank', 500n],
      ]),
    );
  });
  it('keeps a fee together with its transfer', () => {
    expect(transfer('checking', 'savings', 10000n, { categoryId: 'fees', amount: 40n })).toEqual([
      { accountId: 'savings', amount: 10000n },
      { accountId: 'fees', amount: 40n },
      { accountId: 'checking', amount: -10040n },
    ]);
  });
  it('records income and opening debt', () => {
    expect(income('bank', 'salary', 100n)[1]).toEqual({ accountId: 'salary', amount: -100n });
    expect(adjustment('card', 'opening', -900n)[1]).toEqual({ accountId: 'opening', amount: 900n });
  });
  it('refuses anything that does not add up', () => {
    expect(() =>
      balanced([
        { accountId: 'a', amount: 1n },
        { accountId: 'b', amount: -2n },
      ]),
    ).toThrow('zero');
    expect(() =>
      balanced([
        { accountId: 'a', amount: 0n },
        { accountId: 'b', amount: 0n },
      ]),
    ).toThrow();
    expect(() => expense('card', [])).toThrow();
    expect(() => expense('card', [{ accountId: 'food', amount: -5n }])).toThrow();
    expect(() => transfer('a', 'a', 5n)).toThrow();
  });
});
