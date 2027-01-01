import { expect, it } from 'vitest';
import { firstInstallment, installmentDates, installmentParts, sum } from './index.ts';

it('divides several purchases, and the rest of each month is interest', () => {
  const months = installmentParts([300_00n, 200_00n, 100_00n], 6, 108_00n)!;
  expect(months[0]).toEqual({ lines: [50_00n, 33_33n, 16_66n], interest: 8_01n });
  for (const m of months) expect(sum(m.lines) + m.interest).toBe(108_00n);
  expect([0, 1, 2].map((i) => sum(months.map((m) => m.lines[i]!)))).toEqual([
    300_00n,
    200_00n,
    100_00n,
  ]);
  expect(sum(months.map((m) => m.interest))).toBe(48_00n);
});

it('has no interest when the bank only rounds', () => {
  for (const monthly of [null, 33_33n, 33_34n]) {
    const months = installmentParts([100_00n], 3, monthly)!;
    expect(sum(months.flatMap((m) => m.lines))).toBe(100_00n);
    expect(months.every((m) => m.interest >= 0n && m.interest <= 1n)).toBe(true);
  }
});

it('refuses what does not cover the purchases', () => {
  expect(installmentParts([100_00n], 3, 30_00n)).toBeNull();
  expect(installmentParts([2n], 3, null)).toBeNull();
  expect(installmentParts([100n], 1, null)).toBeNull();
  expect(installmentParts([], 3, null)).toBeNull();
});

it('starts with the statement that brings the purchase', () => {
  expect(firstInstallment('2027-01-10', 15)).toBe('2027-01');
  expect(firstInstallment('2027-01-16', 15)).toBe('2027-02');
  expect(firstInstallment('2027-02-28', 31)).toBe('2027-02');
  expect(firstInstallment('2026-12-05', null)).toBe('2027-01');
  expect(installmentDates('2027-01', 3, '2027-01-10')).toEqual([
    '2027-01-10',
    '2027-02-01',
    '2027-03-01',
  ]);
});
