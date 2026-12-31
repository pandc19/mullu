import type { Tx } from '@mullu/db';
import { accountBalances, monthlyTotals, schema } from '@mullu/db';
import type {
  Account,
  AccountGroup,
  AccountKind,
  Book,
  Category,
  LedgerRecord,
  MonthRecords,
} from '@mullu/schemas';
import { accountGroups, groupOf } from '@mullu/schemas';
import { and, desc, eq, exists, inArray, ne, sql } from 'drizzle-orm';
import { AppError } from './errors.ts';
import { today } from './ledger.ts';

const { account, occurrence, posting, transaction, workspace } = schema;

/** Records as people see them: one line with an amount, instead of postings. */
async function records(
  tx: Tx,
  status: 'posted' | 'void',
  only: { limit: number } | { month: string },
): Promise<LedgerRecord[]> {
  const query = tx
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
    .where(
      and(
        eq(transaction.status, status),
        ne(transaction.type, 'opening'),
        'month' in only
          ? sql`to_char(${transaction.localDate}, 'YYYY-MM') = ${only.month}`
          : undefined,
      ),
    )
    .orderBy(
      desc(status === 'void' ? transaction.updatedAt : transaction.localDate),
      desc(transaction.createdAt),
      desc(transaction.id),
    );
  const rows = await ('limit' in only ? query.limit(only.limit) : query);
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
  const sum = (list: Account[]) =>
    String(
      list
        .filter((a) => a.currency === ws.baseCurrency)
        .reduce((total, a) => total + BigInt(a.balance), 0n),
    );
  return {
    workspace: { id: ws.id, name: ws.name, currency: ws.baseCurrency, timeZone: ws.timeZone },
    user,
    today: date,
    total: sum(accounts),
    groups: Object.fromEntries(
      (Object.keys(accountGroups) as AccountGroup[]).map((group) => [
        group,
        sum(accounts.filter((a) => !a.hidden && groupOf(a.kind) === group)),
      ]),
    ) as Book['groups'],
    month: { spending: String(month?.spending ?? 0n), income: String(month?.income ?? 0n) },
    accounts,
    categories,
    recent: await records(tx, 'posted', { limit: 40 }),
    trash: await records(tx, 'void', { limit: 20 }),
  };
}

export async function readMonth(tx: Tx, month: string): Promise<MonthRecords> {
  const [totals] = await monthlyTotals(tx, month);
  const [oldest] = await tx
    .select({ month: sql<string | null>`to_char(min(${transaction.localDate}), 'YYYY-MM')` })
    .from(transaction)
    .where(and(eq(transaction.status, 'posted'), ne(transaction.type, 'opening')));
  return {
    month,
    first: oldest?.month ?? month,
    spending: String(totals?.spending ?? 0n),
    income: String(totals?.income ?? 0n),
    records: await records(tx, 'posted', { month }),
  };
}
