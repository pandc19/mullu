import { parseMinor, plain } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Language } from '@mullu/i18n';
import { isTextKey, languageNames, translate } from '@mullu/i18n';
import type { SearchResult } from '@mullu/schemas';
import { and, eq, exists, isNull, ne, or, sql } from 'drizzle-orm';
import { has, records } from './book.ts';

const { account, posting, transaction } = schema;
const languages = Object.keys(languageNames) as Language[];
const SHOWN = 100;

const inEveryLanguage = (key: string) =>
  isTextKey(key) ? languages.map((l) => plain(translate(l, key))) : [];
const months = languages.flatMap((l) =>
  Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    name: plain(
      new Date(Date.UTC(2026, i)).toLocaleDateString(l, { month: 'long', timeZone: 'UTC' }),
    ),
  })),
);

/**
 * Every word must match something: the name, the category (its main one too), an account, the
 * amount, the month or the year. Capitals and accents don't matter, in either language.
 */
export async function search(tx: Tx, text: string): Promise<SearchResult> {
  const all = await tx.select().from(account).where(ne(account.class, 'equity'));
  const namesOf = (row: (typeof all)[number]) => [
    plain(row.name),
    ...inEveryLanguage(`starter.${row.starterKey}`),
  ];
  // The same as `plain`, done by the database.
  const name = sql`replace(regexp_replace(normalize(lower(${transaction.description}), NFD), '[\\u0300-\\u036f]', '', 'g'), '’', '''')`;

  const matches = (word: string) => {
    const named = all.filter((row) => namesOf(row).some((n) => n.includes(word)));
    const ids = new Set(named.map((row) => row.id));
    const family = all.filter((row) => ids.has(row.id) || (row.parentId && ids.has(row.parentId)));
    const cents = parseMinor(word.replace('$', ''));
    const month = months.find((m) => m.name === word)?.month;
    const types = (['transfer', 'adjustment'] as const).filter((type) =>
      inEveryLanguage(type).some((n) => n.includes(word)),
    );
    return or(
      sql`strpos(${name}, ${word}) > 0`,
      family.length
        ? has(
            tx,
            family.map((row) => row.id),
          )
        : undefined,
      cents
        ? exists(
            tx
              .select({ one: sql`1` })
              .from(posting)
              .where(
                and(
                  eq(posting.transactionId, transaction.id),
                  sql`abs(${posting.amount}) = ${String(cents)}::bigint`,
                ),
              ),
          )
        : undefined,
      month ? sql`extract(month from ${transaction.localDate}) = ${month}` : undefined,
      /^[12]\d{3}$/.test(word)
        ? sql`extract(year from ${transaction.localDate}) = ${Number(word)}`
        : undefined,
      // An unnamed transfer is shown with this word as its name.
      ...types.map((type) => eq(transaction.type, type)),
    );
  };
  // A purchase in installments is found once, whole, on the day it was bought.
  const where = and(isNull(transaction.planId), ...plain(text).split(/\s+/).map(matches));

  const [totals] = await tx
    .select({
      count: sql<number>`count(distinct ${transaction.id})::int`,
      spending: sql<string>`coalesce(sum(${posting.amount}) filter (where ${account.class} = 'expense'), 0)`,
      income: sql<string>`coalesce(-sum(${posting.amount}) filter (where ${account.class} = 'income'), 0)`,
    })
    .from(transaction)
    .innerJoin(posting, eq(posting.transactionId, transaction.id))
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(and(eq(transaction.status, 'posted'), ne(transaction.type, 'opening'), where));
  return {
    count: totals!.count,
    spending: String(totals!.spending),
    income: String(totals!.income),
    records: await records(tx, 'posted', { limit: SHOWN, where }),
  };
}
