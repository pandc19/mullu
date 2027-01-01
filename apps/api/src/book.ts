import { chargesIn, sum as sumOf } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { accountBalances, investmentGains, monthlyTotals, schema } from '@mullu/db';
import type {
  Account,
  AccountColor,
  AccountGroup,
  AccountIcon,
  AccountKind,
  Book,
  Category,
  History,
  LedgerRecord,
  MonthRecords,
} from '@mullu/schemas';
import { accountGroups, countsByKind, groupOf } from '@mullu/schemas';
import type { SQL } from 'drizzle-orm';
import { and, between, desc, eq, exists, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { readCards } from './cards.ts';
import { AppError } from './errors.ts';
import { readGoals } from './goals.ts';
import { moneyAccount, today } from './ledger.ts';
import { expensesNamed, paidBackFor } from './paybacks.ts';
import { plansOf, readPlans } from './installments.ts';
import { readOwed, readPeople, sharesOf } from './owed.ts';
import { readPayers } from './payers.ts';
import { readRules } from './rules.ts';
import { familyOf, readSpending } from './spending.ts';
import { untilPaid } from './until-paid.ts';

const { account, accountImage, occurrence, posting, transaction, workspace } = schema;

/** The month of a record, such as "2026-01". */
const monthOf = sql<string>`to_char(${transaction.localDate}, 'YYYY-MM')`;

export const has = (tx: Tx, accountIds: string[]) =>
  exists(
    tx
      .select({ one: sql`1` })
      .from(posting)
      .where(
        and(eq(posting.transactionId, transaction.id), inArray(posting.accountId, accountIds)),
      ),
  );

/** Records as people see them: one line with an amount, instead of postings. */
export async function records(
  tx: Tx,
  status: 'posted' | 'void',
  only:
    | { limit: number; single?: boolean; where?: SQL | undefined }
    | { from: string; to: string; within?: string[] | undefined; sign?: bigint },
): Promise<LedgerRecord[]> {
  const query = tx
    .select({
      id: transaction.id,
      type: transaction.type,
      date: transaction.localDate,
      name: transaction.description,
      ruleId: occurrence.ruleId,
      paysBack: transaction.paysBack,
    })
    .from(transaction)
    .leftJoin(occurrence, eq(occurrence.transactionId, transaction.id))
    .where(
      and(
        eq(transaction.status, status),
        notInArray(transaction.type, ['opening', 'deferral']),
        'from' in only ? between(monthOf, only.from, only.to) : undefined,
        'single' in only ? isNull(occurrence.id) : undefined,
        'where' in only ? only.where : undefined,
        'from' in only && only.within ? has(tx, only.within) : undefined,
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
      charge: posting.charge,
      rate: posting.rate,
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

  const paidBack = await paidBackFor(
    tx,
    rows.filter((row) => row.type === 'expense').map((row) => row.id),
  );
  const plans = await plansOf(
    tx,
    rows.map((row) => row.id),
  );
  const owed = await sharesOf(
    tx,
    rows.filter((row) => row.type === 'expense').map((row) => row.id),
  );
  const expenses = await expensesNamed(
    tx,
    rows.flatMap((row) => row.paysBack ?? []),
  );
  const sign = ('sign' in only && only.sign) || 1n;
  return rows.map((row) => {
    const own = lines.filter((line) => line.transactionId === row.id);
    const money = own.filter((line) => line.class === 'asset' || line.class === 'liability');
    const category = own.find(
      (line) => !line.charge && (line.class === 'expense' || line.class === 'income'),
    );
    const charged = sumOf(own.filter((line) => line.charge).map((line) => line.amount));
    // An imported record may have no account: the other side of its category is its amount.
    const total = (money.length ? money : own.filter((line) => line.class === 'equity')).reduce(
      (sum, line) => sum + line.amount,
      0n,
    );
    const type = row.type === 'opening' || row.type === 'deferral' ? 'adjustment' : row.type;
    const plan = plans.get(row.id) ?? null;
    // An installment is what it counts: its parts, and the interest that the card adds.
    const part = sumOf(own.filter((line) => line.class === 'expense').map((line) => line.amount));
    const to = type === 'transfer' ? money.find((line) => line.amount > 0n) : undefined;
    const from = money.find((line) => line !== to);
    return {
      ...row,
      type,
      paidBack: paidBack.get(row.id) ?? null,
      owed: owed.get(row.id) ?? [],
      plan,
      paysBack: expenses.get(row.paysBack ?? '') ?? null,
      // Charges leave the account on top of an expense, and before an income arrives.
      amount: String(
        type === 'installment'
          ? part
          : to
            ? to.amount
            : type === 'expense'
              ? -total - charged
              : total + charged,
      ),
      total: String(
        type === 'installment' ? part : to ? to.amount : type === 'expense' ? -total : total,
      ),
      charges: type === 'installment' ? [] : chargesIn(own),
      accountId: type === 'installment' ? (plan?.accountId ?? null) : (from?.accountId ?? null),
      toAccountId: to?.accountId ?? null,
      categoryId: category?.accountId ?? null,
      fee: type === 'transfer' && category ? String(category.amount) : null,
      ...('from' in only && only.within
        ? {
            // What a category receives is what the person spends.
            change: String(
              sign *
                own
                  .filter((line) => only.within!.includes(line.accountId))
                  .reduce((sum, line) => sum + line.amount, 0n),
            ),
          }
        : {}),
    };
  });
}

/** Every record there is, for the export. */
export const allRecords = (tx: Tx, status: 'posted' | 'void') =>
  records(tx, status, { limit: 2_147_483_647 });

export async function readBook(tx: Tx, user: Book['user']): Promise<Book> {
  const [ws] = await tx.select().from(workspace);
  if (!ws) throw new AppError('no-workspace');
  const date = await today(tx);
  const rows = await tx.select().from(account).orderBy(account.createdAt, account.id);
  const balances = new Map((await accountBalances(tx)).map((row) => [row.id, row.balance]));
  const gains = await investmentGains(tx);
  const installments = await readPlans(tx, date);
  const cards = await readCards(tx, date, balances, installments.notAsked);
  const uses = new Map(
    (
      await tx
        .select({ id: posting.accountId, records: sql<number>`count(*)::int` })
        .from(posting)
        .innerJoin(transaction, eq(transaction.id, posting.transactionId))
        .where(and(eq(transaction.status, 'posted'), isNull(transaction.planId)))
        .groupBy(posting.accountId)
    ).map((row) => [row.id, row.records]),
  );
  const [month] = await monthlyTotals(tx, date.slice(0, 7));

  const images = new Map(
    (
      await tx.select({ id: accountImage.id, account: accountImage.accountId }).from(accountImage)
    ).map((row) => [row.account, row.id]),
  );
  const accounts = rows.flatMap((row): Account[] =>
    row.class === 'asset' || row.class === 'liability'
      ? [
          {
            id: row.id,
            name: row.name,
            kind: row.kind as AccountKind,
            currency: row.currency,
            balance: String(balances.get(row.id) ?? 0n),
            gain: row.kind === 'investment' ? String(gains.get(row.id) ?? 0n) : null,
            icon: row.icon as AccountIcon | null,
            color: row.color as AccountColor | null,
            image: images.get(row.id) ?? null,
            hidden: row.archivedAt !== null || row.deletedAt !== null,
            deleted: row.deletedAt !== null,
            isDefault: row.isDefault,
            inTotal: row.inTotal ?? countsByKind(row.kind as AccountKind),
            card: cards.get(row.id) ?? null,
          },
        ]
      : [],
  );
  const apart = accounts.filter((a) => !a.deleted && !a.inTotal && BigInt(a.balance) !== 0n);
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
  const spending = await readSpending(tx, date.slice(0, 7), rows);
  const rules = await readRules(tx, rows);
  const mains = new Set(categories.filter((c) => !c.parentId).map((c) => c.id));
  const isMain = (c: { id: string }) => mains.has(c.id);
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
    total: sum(accounts.filter((a) => !a.deleted && a.inTotal)),
    notInTotal: apart.length ? sum(apart) : null,
    groups: Object.fromEntries(
      (Object.keys(accountGroups) as AccountGroup[]).map((group) => [
        group,
        sum(accounts.filter((a) => !a.hidden && groupOf(a.kind) === group)),
      ]),
    ) as Book['groups'],
    month: {
      spending: String(month?.spending ?? 0n),
      income: String(month?.income ?? 0n),
      spentIn: spending.categories.filter(isMain),
      receivedFrom: spending.sources.filter(isMain),
    },
    budget: spending.budget,
    aside: spending.aside,
    accounts,
    categories,
    ...rules,
    untilPaid: untilPaid(accounts, rules.upcoming, date, ws.baseCurrency, installments.later),
    payers: await readPayers(tx, date),
    installments: installments.plans,
    owed: await readOwed(tx),
    people: await readPeople(tx),
    goals: await readGoals(tx, accounts, date),
    recent: await records(tx, 'posted', { limit: 40 }),
    // A skipped payment is restored from its series.
    trash: await records(tx, 'void', { limit: 20, single: true }),
  };
}

/** The oldest month with records. */
export async function firstMonth(tx: Tx, within?: string[]): Promise<string | null> {
  const [oldest] = await tx
    .select({ month: sql<string | null>`to_char(min(${transaction.localDate}), 'YYYY-MM')` })
    .from(transaction)
    .where(
      and(
        eq(transaction.status, 'posted'),
        notInArray(transaction.type, ['opening', 'deferral']),
        within ? has(tx, within) : undefined,
      ),
    );
  return oldest?.month ?? null;
}

/** All the money that left and entered, in records seen from one account or category. */
function outAndIn(list: LedgerRecord[], ofCategory = false) {
  // A purchase in installments counts in its months, and not whole. In its account it is whole.
  const counted = list.filter((r) => !ofCategory || !r.plan || r.plan.number !== null);
  const changes = counted.map((r) => BigInt(r.change ?? 0));
  const sum = (some: bigint[]) => String(some.reduce((total, n) => total + n, 0n));
  return {
    spending: sum(changes.filter((n) => n < 0n).map((n) => -n)),
    income: sum(changes.filter((n) => n > 0n)),
  };
}

export async function readMonth(
  tx: Tx,
  month: string,
  only: { account?: string | undefined; category?: string | undefined } = {},
): Promise<MonthRecords> {
  if (only.account) await moneyAccount(tx, only.account);
  const within = only.account
    ? [only.account]
    : only.category
      ? await familyOf(tx, only.category)
      : undefined;
  const list = await records(tx, 'posted', {
    from: month,
    to: month,
    within,
    sign: only.category ? -1n : 1n,
  });
  const first = (await firstMonth(tx, within)) ?? month;
  if (within) {
    return { month, first, ...outAndIn(list, !only.account), records: list };
  }
  const [totals] = await monthlyTotals(tx, month);
  return {
    month,
    first,
    spending: String(totals?.spending ?? 0n),
    income: String(totals?.income ?? 0n),
    records: list,
  };
}

/** Enough for a first look. A month is never cut, so its totals match its records. */
const ENOUGH = 60;

/** Whole months, newest first, of every account or only one. */
export async function readHistory(
  tx: Tx,
  only: { account?: string | undefined; before?: string | undefined },
): Promise<History> {
  if (only.account) await moneyAccount(tx, only.account);
  const within = only.account ? [only.account] : undefined;
  const counts = await tx
    .select({ month: monthOf, records: sql<number>`count(*)::int` })
    .from(transaction)
    .where(
      and(
        eq(transaction.status, 'posted'),
        notInArray(transaction.type, ['opening', 'deferral']),
        only.before ? lt(monthOf, only.before) : undefined,
        within ? has(tx, within) : undefined,
      ),
    )
    .groupBy(monthOf)
    .orderBy(desc(monthOf));
  let shown = 0;
  const months = counts.filter(({ records: n }) => {
    const take = shown < ENOUGH;
    shown += n;
    return take;
  });
  const [newest, oldest] = [months[0]?.month, months.at(-1)?.month];
  if (!newest || !oldest) return { months: [], before: null };
  const list = await records(tx, 'posted', { from: oldest, to: newest, within });
  const totals = new Map(within ? [] : (await monthlyTotals(tx)).map((m) => [m.month, m]));
  return {
    months: months.map(({ month }) => {
      const own = list.filter((r) => r.date.startsWith(month));
      const all = totals.get(month);
      return {
        month,
        ...(within
          ? outAndIn(own)
          : { spending: String(all?.spending ?? 0n), income: String(all?.income ?? 0n) }),
        records: own,
      };
    }),
    before: months.length < counts.length ? oldest : null,
  };
}
