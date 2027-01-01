import type { LocalDate } from './dates.ts';
import { addMonths } from './dates.ts';

export interface CardDates {
  /** The last statement that is closed. Purchases of that day are in it. */
  cut: LocalDate;
  /** The last day to pay it. */
  due: LocalDate;
  /** When the current one closes. It can be today. */
  next: LocalDate;
}

/** A day that a month doesn't have, such as the 31st, is its last one. */
export function cardDates(today: LocalDate, statementDay: number, dueDay: number): CardDates {
  const month = `${today.slice(0, 7)}-01`;
  const cutIn = (months: number) => addMonths(month, months, statementDay);
  const last = cutIn(0) < today ? 0 : -1;
  const cut = cutIn(last);
  const sameMonth = addMonths(month, last, dueDay);
  return {
    cut,
    due: sameMonth > cut ? sameMonth : addMonths(month, last + 1, dueDay),
    next: cutIn(last + 1),
  };
}
