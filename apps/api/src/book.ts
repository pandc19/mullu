import type { Tx } from '@mullu/db';
import { accountBalances, monthlyTotals, schema } from '@mullu/db';
import type { Account, AccountKind, Book, Category, LedgerRecord } from '@mullu/schemas';
import { and, desc, eq, exists, inArray, ne, sql } from 'drizzle-orm';
import { AppError } from './errors.ts';
import { today } from './ledger.ts';

const { account, occurrence, posting, transaction, workspace } = schema;

/** Records as people see them: one line with an amount, instead of postings. */
async function records(tx: Tx, status: 'posted' | 'void', limit: number): Promise<LedgerRecord[]> {
  const rows = await tx
    .select({
      id: transaction.id,
      type: transaction.type,
      date: transaction.localDate,
      name: transaction.description,
      recurring: exists(
        tx
          .select({ one: sql`1` })
          .from(occurrence)
          .where(eq(occurrence.transactionId, transaction.id)),
      ).mapWith(Boolean),
    })
    .from(transaction)
    .where(and(eq(transaction.status, status), ne(transaction.type, 'opening')))
    .orderBy(
      desc(status === 'void' ? transaction.updatedAt : transaction.localDate),
      desc(transaction.createdAt),
      desc(transaction.id),
    )
    .limit(limit);
  if (!rows.length) return [];
  const lines = await tx
    .select({
      transactionId: posting.transactionId,
      accountId: posting.accountId,
      amount: posting.amount,
      class: account.class,
    })
    .from(posting)
    .innerJoin(account, eq(account.id, posting.accountId))
    .where(
      inArray(
        posting.transactionId,
        rows.map((row) => row.id),
      ),
    );

  return rows.map((row) => {
    const own = lines.filter((line) => line.transactionId === row.id);
    const money = own.filter((line) => line.class === 'asset' || line.class === 'liability');
    const category = own.find((line) => line.class === 'expense' || line.class === 'income');
    const total = money.reduce((sum, line) => sum + line.amount, 0n);
    const type = row.type === 'opening' ? 'adjustment' : row.type;
    const to = type === 'transfer' ? money.find((line) => line.amount > 0n) : undefined;
    const from = money.find((line) => line !== to) ?? own[0]!;
    return {
      ...row,
      type,
      amount: String(to ? to.amount : type === 'expense' ? -total : total),
      accountId: from.accountId,
      toAccountId: to?.accountId ?? null,
      categoryId: category?.accountId ?? null,
    };
  });
}

export async function readBook(tx: Tx, user: Book['user']): Promise<Book> {
  const [ws] = await tx.select().from(workspace);
  if (!ws) throw new AppError('no-workspace');
  const date = await today(tx);
  const rows = await tx.select().from(account).orderBy(account.createdAt, account.id);
  const balances = new Map((await accountBalances(tx)).map((row) => [row.id, row.balance]));
  const uses = new Map(
    (
      await tx
        .select({ id: posting.accountId, records: sql<number>`count(*)::int` })
        .from(posting)
        .innerJoin(transaction, eq(transaction.id, posting.transactionId))
        .where(eq(transaction.status, 'posted'))
        .groupBy(posting.accountId)
    ).map((row) => [row.id, row.records]),
  );
  const [month] = await monthlyTotals(tx, date.slice(0, 7));

  const accounts = rows.flatMap((row): Account[] =>
    row.class === 'asset' || row.class === 'liability'
      ? [
          {
            id: row.id,
            name: row.name,
            kind: row.kind as AccountKind,
            currency: row.currency,
            balance: String(balances.get(row.id) ?? 0n),
            hidden: row.archivedAt !== null,
          },
        ]
      : [],
  );
  const categories = rows.flatMap((row): Category[] =>
    row.class === 'expense' || row.class === 'income'
      ? [
          {
            id: row.id,
            type: row.class,
            name: row.name,
            starterKey: row.starterKey,
            parentId: row.parentId,
            hidden: row.archivedAt !== null,
            records: uses.get(row.id) ?? 0,
          },
        ]
      : [],
  );
  return {
    workspace: { id: ws.id, name: ws.name, currency: ws.baseCurrency, timeZone: ws.timeZone },
    user,
    today: date,
    total: String(
      accounts
        .filter((a) => a.currency === ws.baseCurrency)
        .reduce((sum, a) => sum + BigInt(a.balance), 0n),
    ),
    month: { spending: String(month?.spending ?? 0n), income: String(month?.income ?? 0n) },
    accounts,
    categories,
    recent: await records(tx, 'posted', 40),
    trash: await records(tx, 'void', 20),
  };
}
