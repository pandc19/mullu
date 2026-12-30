/** Calendar dates are 'YYYY-MM-DD' strings with no time zone. */
export type LocalDate = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function parts(date: LocalDate): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Not a date: ${date}`);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`Not a date: ${date}`);
  }
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const { year, month, day } = parts(date);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Adds months and lands on `day`, or on the last day of shorter months. */
export function addMonths(date: LocalDate, months: number, day = parts(date).day): LocalDate {
  const from = parts(date);
  const index = from.year * 12 + (from.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  const utc = (d: LocalDate) => {
    const { year, month, day } = parts(d);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

export function monthsBetween(from: LocalDate, to: LocalDate): number {
  const [a, b] = [parts(from), parts(to)];
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/** The calendar date of an instant in a time zone, so an evening purchase keeps its day. */
export function localDate(instant: Date, timeZone: string): LocalDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}
