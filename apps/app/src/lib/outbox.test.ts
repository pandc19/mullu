import type { Book, NewRecord } from '@mullu/schemas';
import { expect, it } from 'vitest';
import type { Unsent } from './outbox';
import { add, answered, discard, retry, withUnsent } from './outbox';

const record = (id: string, changes: object = {}) =>
  ({ id, type: 'expense', amount: '650', ...changes }) as NewRecord;
const list = add(add([], 'me', record('a')), 'me', record('b'));

it('keeps each record once, in the order it was typed', () => {
  const again = add(list, 'me', record('a', { amount: '700' }));
  expect(again.map((u) => u.record)).toMatchObject([{ id: 'b' }, { id: 'a', amount: '700' }]);
});

it('lets go of a record once the server has it, and keeps one it refused', () => {
  expect(answered(list, list[0]!)).toEqual([list[1]]);
  const refused = answered(list, list[0]!, 'not-found');
  expect(refused[0]).toMatchObject({ problem: 'not-found' });
  expect(retry(refused, 'a')).toEqual(list);
});

it('still deletes a record that was deleted while it was being sent', () => {
  const now = discard(list, 'a');
  expect(answered(now, list[0]!)).toEqual(now);
  // Nothing to delete on the server is fine too.
  expect(answered(now, now[0]!, 'not-found')).toEqual([list[1]]);
});

it('does not ask again for a month that is paid in an unsent record', () => {
  const book = {
    payers: [
      { id: 'p', waiting: ['2027-01', '2027-02'], next: '2027-03' },
      { id: 'q', waiting: ['2027-02'], next: null },
    ],
  } as unknown as Book;
  const paid = (month: string): Unsent => ({
    record: record(month, { type: 'income', payer: { id: 'p', month } }),
    owner: 'me',
  });
  expect(withUnsent(book, [paid('2027-02'), paid('2027-03')]).payers).toMatchObject([
    { waiting: ['2027-01'], next: null },
    { waiting: ['2027-02'] },
  ]);
});
