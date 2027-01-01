import { expect, it } from 'vitest';
import { average, formatMinor, parseMinor, roundUp } from './index.ts';

it('reads typed amounts exactly, with a point or a comma', () => {
  expect(['6.5', '6,50', '1250', '0.07', '6.', '0.1'].map(parseMinor)).toEqual([
    650n,
    650n,
    125000n,
    7n,
    600n,
    10n,
  ]);
  expect(['', '.', '-1', '1.234', '1,234.50', 'abc'].map(parseMinor)).toEqual(
    Array.from({ length: 6 }, () => undefined),
  );
  expect(formatMinor(parseMinor('1234.5')!)).toBe('1,234.50');
});

it('averages to the nearest cent, and rounds up to a whole unit', () => {
  expect([average(100n, 3), average(200n, 3), average(-200n, 3), average(0n, 5)]).toEqual([
    33n,
    67n,
    -67n,
    0n,
  ]);
  expect([1n, 1200n, 1201n].map(roundUp)).toEqual([100n, 1200n, 1300n]);
});
