import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Language, TextKey } from '@mullu/i18n';
import { isTextKey, translate } from '@mullu/i18n';
import type { Cell, PeopleSheet } from '@mullu/importer/backup';
import { writeBackup } from '@mullu/importer/backup';
import type { Book, LedgerRecord } from '@mullu/schemas';
import { eq } from 'drizzle-orm';
import { allRecords, readBook } from './book.ts';

/** Spreadsheets only know decimal numbers. This is for reading; the hidden sheets keep the cents. */
const decimal = (cents: string) => Number(cents) / 100;

/** The whole budget as an Excel file: to read it, to keep it, or to load it somewhere else. */
export async function exportBudget(tx: Tx, user: Book['user'], language: Language) {
  const t = (key: TextKey) => translate(language, key);
  const book = await readBook(tx, user);
  const { transaction, transactionTag, tag } = schema;
  const notes = new Map(
    (await tx.select({ id: transaction.id, note: transaction.note }).from(transaction)).map((r) => [
      r.id,
      r.note,
    ]),
  );
  const tags = new Map<string, string[]>();
  for (const row of await tx
    .select({ id: transactionTag.transactionId, name: tag.name })
    .from(transactionTag)
    .innerJoin(tag, eq(tag.id, transactionTag.tagId)))
    tags.set(row.id, [...(tags.get(row.id) ?? []), row.name]);

  const accounts = new Map(book.accounts.map((a) => [a.id, a.name]));
  const categories = new Map(book.categories.map((c) => [c.id, c]));
  const nameOf = (id: string | null | undefined) => {
    const category = categories.get(id ?? '');
    const key = `starter.${category?.starterKey}`;
    return isTextKey(key) ? t(key) : (category?.name ?? null);
  };
  const line = (r: LedgerRecord, deleted: boolean): Cell[] => {
    const parent = categories.get(r.categoryId ?? '')?.parentId;
    return [
      r.date,
      t(r.type),
      nameOf(parent ?? r.categoryId),
      parent ? nameOf(r.categoryId) : null,
      r.name || null,
      accounts.get(r.accountId ?? '') ?? null,
      accounts.get(r.toAccountId ?? '') ?? null,
      decimal(r.amount),
      notes.get(r.id) ?? null,
      tags.get(r.id)?.join(', ') ?? null,
      deleted ? t('export.yes') : null,
    ];
  };
  const sheets: PeopleSheet[] = [
    {
      name: t('records.title'),
      header: [
        t('add.date'),
        t('export.type'),
        t('export.category'),
        t('export.subcategory'),
        t('name'),
        t('export.account'),
        t('export.toAccount'),
        t('export.amount'),
        t('export.note'),
        t('export.tags'),
        t('export.deleted'),
      ],
      rows: [
        ...(await allRecords(tx, 'posted')).map((r) => line(r, false)),
        ...(await allRecords(tx, 'void')).map((r) => line(r, true)),
      ],
      widths: [11, 12, 20, 20, 30, 20, 20, 12, 30, 20, 10],
      money: [7],
    },
    {
      name: t('nav.accounts'),
      header: [t('name'), t('export.type'), t('export.balance'), t('hidden')],
      rows: book.accounts.map((a) => [
        a.name,
        t(`kind.${a.kind}`),
        decimal(a.balance),
        a.hidden ? t('export.yes') : null,
      ]),
      widths: [26, 16, 14, 10],
      money: [2],
    },
  ];
  return { file: await writeBackup(tx, sheets), name: `mullu-${book.today}.xlsx` };
}
