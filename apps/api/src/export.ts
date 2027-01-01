import { chargesOn } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Language, TextKey } from '@mullu/i18n';
import { isTextKey, translate } from '@mullu/i18n';
import type { Cell, PeopleSheet } from '@mullu/importer/backup';
import { and, eq } from 'drizzle-orm';
import { writeBackup } from '@mullu/importer/backup';
import type { Book, LedgerRecord } from '@mullu/schemas';
import { allRecords, readBook } from './book.ts';

/** Spreadsheets only know decimal numbers. This is for reading; the hidden sheets keep the cents. */
const decimal = (cents: string) => Number(cents) / 100;

/** The whole budget as an Excel file: to read it, to keep it, or to load it somewhere else. */
export async function exportBudget(tx: Tx, user: Book['user'], language: Language) {
  const t = (key: TextKey) => translate(language, key);
  const book = await readBook(tx, user);
  const { posting, transaction } = schema;
  const notes = new Map(
    (await tx.select({ id: transaction.id, note: transaction.note }).from(transaction)).map((r) => [
      r.id,
      r.note,
    ]),
  );
  const accounts = new Map(book.accounts.map((a) => [a.id, a.name]));
  const categories = new Map(book.categories.map((c) => [c.id, c]));
  const nameOf = (id: string | null | undefined) => {
    const category = categories.get(id ?? '');
    const key = `starter.${category?.starterKey}`;
    return isTextKey(key) ? t(key) : (category?.name ?? null);
  };
  /** The purchase is already there whole, so an installment only adds its interest. */
  const interest = new Map(
    (
      await tx
        .select({ id: posting.transactionId, amount: posting.amount })
        .from(posting)
        .innerJoin(transaction, eq(transaction.id, posting.transactionId))
        .where(and(eq(transaction.type, 'installment'), eq(posting.charge, true)))
    ).map((p) => [p.id, String(p.amount)]),
  );
  const shown = (r: LedgerRecord): LedgerRecord[] => {
    if (r.type !== 'installment') return [r];
    const amount = interest.get(r.id);
    return amount ? [{ ...r, amount, total: amount }] : [];
  };
  const line = (r: LedgerRecord, deleted: boolean): Cell[] => {
    const parent = categories.get(r.categoryId ?? '')?.parentId;
    return [
      r.date,
      t(r.type === 'installment' ? 'expense' : r.type),
      nameOf(parent ?? r.categoryId),
      parent ? nameOf(r.categoryId) : null,
      r.name || null,
      accounts.get(r.accountId ?? '') ?? null,
      accounts.get(r.toAccountId ?? '') ?? null,
      decimal(r.amount),
      r.total === r.amount
        ? r.fee && decimal(r.fee)
        : decimal(String(chargesOn(BigInt(r.amount), r.charges))),
      notes.get(r.id) ?? null,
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
        t('charge.title'),
        t('export.note'),
        t('export.deleted'),
      ],
      rows: [
        ...(await allRecords(tx, 'posted')).flatMap(shown).map((r) => line(r, false)),
        ...(await allRecords(tx, 'void')).map((r) => line(r, true)),
      ],
      widths: [11, 12, 20, 20, 30, 20, 20, 12, 18, 30, 10],
      money: [7, 8],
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
