import { expect, it } from 'vitest';
import { cardDates } from './cards.ts';

const dates = (today: string, cutDay: number, dueDay: number) => {
  const { cut, due, next } = cardDates(today, cutDay, dueDay);
  return [cut, due, next];
};

it('finds the last statement, its last day to pay and the next cut-off', () => {
  expect(dates('2027-01-20', 15, 30)).toEqual(['2027-01-15', '2027-01-30', '2027-02-15']);
  // Paid the month after it closes.
  expect(dates('2027-01-20', 15, 2)).toEqual(['2027-01-15', '2027-02-02', '2027-02-15']);
  expect(dates('2027-01-10', 15, 2)).toEqual(['2026-12-15', '2027-01-02', '2027-01-15']);
});

it('closes at the end of its day', () => {
  expect(dates('2027-01-15', 15, 30)).toEqual(['2026-12-15', '2026-12-30', '2027-01-15']);
});

it('uses the last day of a shorter month', () => {
  expect(dates('2027-03-05', 31, 15)).toEqual(['2027-02-28', '2027-03-15', '2027-03-31']);
  expect(dates('2027-03-05', 30, 31)).toEqual(['2027-02-28', '2027-03-31', '2027-03-30']);
});
