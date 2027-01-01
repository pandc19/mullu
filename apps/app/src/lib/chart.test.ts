import { expect, it } from 'vitest';
import { monthToAverage, part, roundTop } from './chart';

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

it('averages last year until this one has six full months', () => {
  expect(monthToAverage('2027-01-01', '2026-01')).toBe('2026-12');
  expect(monthToAverage('2027-06-30', '2026-01')).toBe('2026-12');
  expect(monthToAverage('2027-07-01', '2026-01')).toBe('2027-07');
  expect(monthToAverage('2027-03-10', '2027-02')).toBe('2027-03');
});
