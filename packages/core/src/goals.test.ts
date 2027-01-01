import { expect, it } from 'vitest';
import { fillGoals, monthlyFor } from './goals.ts';

it('fills one goal after another, and no more than there is', () => {
  expect(fillGoals(1500n, [1000n, 800n, 300n])).toEqual([1000n, 500n, 0n]);
  expect(fillGoals(9000n, [1000n, 800n])).toEqual([1000n, 800n]);
  expect(fillGoals(-200n, [1000n])).toEqual([0n]);
});

it('spreads what is missing over the months left, rounded up', () => {
  expect(monthlyFor(1000n, '2027-01-31', '2027-03-01')).toBe(334n);
  expect(monthlyFor(1000n, '2027-12-15', '2028-01-01')).toBe(500n);
  expect(monthlyFor(1000n, '2027-01-31', '2027-01-01')).toBe(1000n);
  expect(monthlyFor(1000n, '2027-02-01', '2027-01-01')).toBeNull();
});
