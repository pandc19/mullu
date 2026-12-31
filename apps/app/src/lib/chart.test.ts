import { expect, it } from 'vitest';
import { part, roundTop } from './chart';

it('finds a round number just above the largest amount', () => {
  expect([0n, 1n, 9_99n, 10_00n, 12_34n, 260_00n, 7_500_00n].map(roundTop)).toEqual([
    100n,
    100n,
    10_00n,
    10_00n,
    20_00n,
    500_00n,
    10_000_00n,
  ]);
});

it('keeps a bar between empty and full', () => {
  expect(part('50', '200')).toBe(0.25);
  expect(part('300', '200')).toBe(1);
  expect(part('-50', '200')).toBe(0);
  expect(part('50', '0')).toBe(0);
});
