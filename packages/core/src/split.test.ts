import { expect, it } from 'vitest';
import { payOff, splitAmount } from './index.ts';

it('divides equally, and the cents that are left are mine', () => {
  expect(splitAmount(6000n, [null, null], true)).toEqual({ parts: [2000n, 2000n], mine: 2000n });
  expect(splitAmount(1000n, [null, null], true)).toEqual({ parts: [333n, 333n], mine: 334n });
  expect(splitAmount(1000n, [null, null, null], false)).toEqual({
    parts: [334n, 333n, 333n],
    mine: 0n,
  });
});

it('keeps what was typed and divides the rest', () => {
  expect(splitAmount(6000n, [3000n, null], true)).toEqual({ parts: [3000n, 1500n], mine: 1500n });
  expect(splitAmount(6000n, [1000n], false)).toEqual({ parts: [1000n], mine: 5000n });
});

it('refuses more than there is, and parts of nothing', () => {
  expect(splitAmount(1000n, [1100n], true)).toBeNull();
  expect(splitAmount(1000n, [1000n, null], true)).toBeNull();
  expect(splitAmount(1000n, [0n], true)).toBeNull();
  expect(splitAmount(1n, [null], true)).toBeNull();
});

it('pays the oldest first', () => {
  expect(payOff(3000n, [1000n, 2000n])).toEqual([1000n, 2000n]);
  expect(payOff(1500n, [1000n, 2000n])).toEqual([1000n, 500n]);
  expect(payOff(1000n, [1000n, 2000n])).toEqual([1000n]);
  expect(payOff(3500n, [1000n, 2000n])).toEqual([1000n, 2500n]);
});
