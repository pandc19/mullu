import { expect, it } from 'vitest';
import { isIn, noSplit, partsOf, splitFrom, toggle } from './split';

const amounts = (split: typeof noSplit, total: bigint) =>
  partsOf(split, total)?.shares.map((s) => `${s.name} ${s.amount}`);

it('divides among those chosen, and follows the amount', () => {
  const two = toggle(toggle(noSplit, 'Sam '), 'Alex');
  expect(isIn(two, 'sam')).toBe(true);
  expect(amounts(two, 6000n)).toEqual(['Sam 2000', 'Alex 2000']);
  expect(partsOf(two, 9000n)?.mine).toBe(3000n);
  expect(amounts(toggle(two, 'SAM'), 6000n)).toEqual(['Alex 3000']);
  const typed = { ...two, people: two.people.map((p, i) => (i ? p : { ...p, typed: 'x' })) };
  expect(partsOf(typed, 6000n)).toBeNull();
});

it('opens again as it was saved', () => {
  const share = (name: string, amount: string) => ({ id: name, name, amount });
  const even = splitFrom([share('Sam', '2000'), share('Alex', '2000')], 6000n);
  expect(amounts(toggle(even, 'Kim'), 6000n)).toEqual(['Sam 1500', 'Alex 1500', 'Kim 1500']);
  expect(splitFrom([share('Sam', '6000')], 6000n).mine).toBe(false);
  const own = splitFrom([share('Sam', '1000'), share('sam', '500')], 6000n);
  expect(own.people).toEqual([{ id: 'Sam', name: 'Sam', typed: '15.00' }]);
  expect(splitFrom([], 6000n)).toEqual(noSplit);
});
