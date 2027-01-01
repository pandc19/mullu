import { createHash, randomUUID } from 'node:crypto';
import { formatMinor, plain, sum } from '@mullu/core';
import type { Tx } from '@mullu/db';
import { accountBalances, schema } from '@mullu/db';
import { languageNames, isTextKey, translate } from '@mullu/i18n';
import type { Language } from '@mullu/i18n';
import { and, eq, inArray, ne, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Plan } from './budget-app.ts';
import type { Row } from './workbook.ts';

/*
 * Brings a year of the old app into a budget that is already in use, to compare with it. Records
 * join the account with the same name. The balances the user typed already include that year, so
 * each account starts from less (or more) by exactly what is added, and no balance changes. The
 * user says where each old category goes in a review file.
 */

export const HISTORY = 'budget-app-history';
/** Answers in the review file that are not a category. */
export const LEAVE_OUT = 'Leave out';
export const BY_NAME = 'By name';
/** The answer for an old account that is not in the budget. */
export const NO_ACCOUNT = 'No account';
/** The answer for an old account that is no longer used. It is created hidden, with nothing in it. */
export const CLOSED = 'Closed';
/** "Account: Fund" turns a category into transfers with that investment, created if needed. */
const TO_ACCOUNT = /^account:\s*(.+)$/i;
/** "New: Shopping > Courier" creates the category if needed. */
const NEW = /^new:\s*(.+)$/i;

export interface HistoryLine {
  externalId: string;
  date: string;
  occurredAt: Date;
  type: 'expense' | 'income' | 'transfer';
  /** The old category, such as "Food > Dinner". Empty for a transfer. */
  category: string;
  name: string;
  /** The old account. In a transfer, where the money came from. */
  account: string;
  toAccount: string;
  /** Positive when spent or earned. Negative for money returned. */
  amount: bigint;
}

/** Income, spending, transfers and their fees in a year. Openings and corrections stay out. */
export function historyLines(plan: Plan, year: string): HistoryLine[] {
  const accounts = new Map(plan.accounts.map((a) => [a.ref, a]));
  return plan.transactions
    .filter((t) => t.localDate.startsWith(`${year}-`))
    .flatMap((t) => {
      const lines = t.postings.map((p) => ({ ...p, account: accounts.get(p.accountId)! }));
      const held = lines.filter((l) => ['asset', 'liability'].includes(l.account.class));
      const base = { date: t.localDate, occurredAt: t.occurredAt };
      const sent = held.find((l) => l.amount < 0n);
      const received = held.find((l) => l.amount > 0n);
      const move: HistoryLine[] =
        t.type === 'transfer' && sent && received
          ? [
              {
                ...base,
                externalId: `${t.externalIds[0]!}:move`,
                type: 'transfer',
                category: '',
                name: t.note ?? '',
                account: sent.account.name,
                toAccount: received.account.name,
                amount: received.amount,
              },
            ]
          : [];
      return [
        ...move,
        ...lines.flatMap(({ account: category, amount }, i): HistoryLine[] => {
          if (category.class !== 'expense' && category.class !== 'income') return [];
          const parent = accounts.get(category.parentRef ?? '');
          return [
            {
              ...base,
              externalId: `${t.externalIds[0]!}:${i}`,
              type: category.class,
              category: parent ? `${parent.name} > ${category.name}` : category.name,
              name: nameOf(t, category.name),
              account: (sent ?? held[0])?.account.name ?? '',
              toAccount: '',
              amount: category.class === 'income' ? -amount : amount,
            },
          ];
        }),
      ];
    });
}

/** The tag and the note, when both say something. Empty shows the new category instead. */
function nameOf(t: Plan['transactions'][number], category: string): string {
  const [tag] = t.tags;
  // An old subscription with a note arrives as "Name (note)".
  const end = ` (${t.note})`;
  if (t.note && t.description.endsWith(end))
    return `${t.description.slice(0, -end.length)} - ${t.note}`;
  if (tag && t.note && tag.toLowerCase() !== t.note.toLowerCase()) return `${tag} - ${t.note}`;
  return t.description === category ? '' : t.description;
}

export interface ReviewRow {
  type: 'account' | 'expense' | 'income';
  category: string;
  /** Empty: every record of the category that has no row of its own. */
  name: string;
  records: number;
  total: string;
  goesTo: string;
}

const key = (r: { type: string; category: string; name?: string }) =>
  [r.type, r.category, r.name ?? ''].join('|').toLowerCase();

/** One row per old account and category, and one per name where the answer is "By name". Keeps the answers. */
export function reviewRows(lines: HistoryLine[], answers: Map<string, string>): ReviewRow[] {
  const group = (list: HistoryLine[], by: (l: HistoryLine) => string) =>
    [...Map.groupBy(list, by).entries()]
      .map(([, own]) => ({ own, total: sum(own.map((l) => l.amount)) }))
      .sort((a, b) => (a.total < b.total ? 1 : a.total > b.total ? -1 : 0));
  const row = (own: HistoryLine[], total: bigint, name: string): ReviewRow => {
    const { type, category } = own[0]!;
    return {
      type: type as 'expense' | 'income',
      category,
      name,
      records: own.length,
      total: formatMinor(total),
      goesTo: answers.get(key({ type, category, name })) ?? '',
    };
  };
  const used = lines.flatMap((l) => [l.account, l.toAccount]).filter(Boolean);
  const accounts = [...Map.groupBy(used, (name) => name)].map(([category, own]): ReviewRow => ({
    type: 'account',
    category,
    name: '',
    records: own.length,
    total: '',
    goesTo: answers.get(key({ type: 'account', category })) ?? category,
  }));
  const categories = lines.filter((l) => l.type !== 'transfer');
  const rows = group(categories, (l) => key({ type: l.type, category: l.category }))
    .sort((a, b) => a.own[0]!.type.localeCompare(b.own[0]!.type))
    .flatMap(({ own, total }) => {
      const main = row(own, total, '');
      if (main.goesTo.toLowerCase() !== BY_NAME.toLowerCase()) return [main];
      return [
        main,
        ...group(own, (l) => l.name.toLowerCase()).map((g) =>
          row(g.own, g.total, g.own[0]!.name || '(no name)'),
        ),
      ];
    });
  return [...accounts.sort((a, b) => a.category.localeCompare(b.category)), ...rows];
}

const columns = ['Type', 'In the old app', 'Name', 'Records', 'Total', 'Goes to'] as const;
export const reviewSheet = (rows: ReviewRow[]) => [
  [...columns],
  ...rows.map((r) => [r.type, r.category, r.name, r.records, r.total, r.goesTo]),
];
/** The answers in a review file. */
export function readAnswers(rows: Row[]): Map<string, string> {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  return new Map(
    rows.flatMap((row) => {
      const [type, category, name] = [
        text(row['Type']),
        text(row['In the old app']),
        text(row['Name']),
      ];
      const answer = text(row['Goes to']);
      return type && answer ? [[key({ type, category, name }), answer] as const] : [];
    }),
  );
}
function answerFor(line: HistoryLine, answers: Map<string, string>): string | undefined {
  const { type, category, name } = line;
  const general = answers.get(key({ type, category }));
  if (general?.toLowerCase() !== BY_NAME.toLowerCase()) return general;
  return answers.get(key({ type, category, name: name || '(no name)' }));
}

type NewRow = typeof schema.account.$inferInsert & { id: string };
type Category = Pick<NewRow, 'id' | 'name' | 'class' | 'parentId' | 'starterKey'>;
/** Names that starter categories had, so a review file filled in back then still works. */
const former: Record<string, string[]> = { paidBack: ['Paid back to me', 'Me devolvieron'] };

/** Finds a category by its name in any language: "Food > Groceries" or just "Groceries". */
function finder(categories: Category[]) {
  const names = (c: Category) => {
    const starter = `starter.${c.starterKey}`;
    return [
      c.name,
      ...(former[c.starterKey ?? ''] ?? []),
      ...(isTextKey(starter)
        ? (Object.keys(languageNames) as Language[]).map((l) => translate(l, starter))
        : []),
    ].map((n) => n.toLowerCase());
  };
  return (type: string, answer: string): string | undefined => {
    const [own, parent] = answer
      .toLowerCase()
      .split('>')
      .map((n) => n.trim())
      .reverse();
    const found = categories.filter((c) => {
      if (c.class !== type || !names(c).includes(own!)) return false;
      const above = categories.find((p) => p.id === c.parentId);
      return parent === undefined || (above !== undefined && names(above).includes(parent));
    });
    // "Food" is the main category, not a subcategory with the same name.
    const main = parent === undefined ? found.filter((c) => !c.parentId) : [];
    const [only, ...more] = main.length ? main : found;
    return more.length ? undefined : only?.id;
  };
}

export interface HistoryResult {
  /** Accounts and categories that did not exist. */
  created: string[];
  added: number;
  known: number;
  leftOut: number;
  transfers: number;
  /** Totals by where they went, the largest first. */
  totals: { category: string; type: string; records: number; total: bigint }[];
  /** Records already in Mullu, recurring ones included, with the same day, kind and amount as one that was added. */
  repeated: string[];
}

export async function saveHistory(
  tx: Tx,
  workspaceId: string,
  plan: Plan,
  lines: HistoryLine[],
  answers: Map<string, string>,
): Promise<HistoryResult> {
  const s = schema;
  if (plan.problems.length)
    throw new Error(`The export has problems:\n${plan.problems.join('\n')}`);
  const [workspace] = await tx.select().from(s.workspace);
  if (workspace?.baseCurrency !== plan.baseCurrency)
    throw new Error(`The budget does not use ${plan.baseCurrency}`);

  const categories = await tx
    .select()
    .from(s.account)
    .where(inArray(s.account.class, ['expense', 'income']));
  const created: NewRow[] = [];
  const create = (row: Pick<NewRow, 'name' | 'class' | 'kind'> & Partial<NewRow>) => {
    const full = { id: randomUUID(), workspaceId, currency: plan.baseCurrency, ...row };
    created.push(full);
    return full;
  };
  /** The category an answer means, created if it says so. */
  const categoryOf = (type: 'expense' | 'income', answer: string): string | undefined => {
    const path = NEW.exec(answer)?.[1];
    if (!path) return finder(categories)(type, answer);
    const known = finder([...categories, ...created])(type, path);
    if (known) return known;
    const [name, parent] = path
      .split('>')
      .map((n) => n.trim())
      .reverse();
    const parentId = parent ? finder(categories)(type, parent) : null;
    if (!name || parentId === undefined) return undefined;
    return create({ name, class: type, kind: 'category', parentId }).id;
  };
  const missing = new Set<string>();
  const holders = await tx
    .select()
    .from(s.account)
    .where(inArray(s.account.class, ['asset', 'liability']));
  const named = (name: string) =>
    [...holders, ...created.filter((a) => a.class === 'asset' || a.class === 'liability')].filter(
      (a) => plain(a.name) === plain(name),
    );
  /** The account of this budget. Null when the user said it has none. */
  const accountOf = (old: string): string | null => {
    const given = answers.get(key({ type: 'account', category: old })) ?? old;
    if (!old || given.toLowerCase() === NO_ACCOUNT.toLowerCase()) return null;
    const closed = given.toLowerCase() === CLOSED.toLowerCase();
    const answer = closed ? old : given;
    const found = named(answer);
    if (closed && !found.length) {
      const debt = plan.accounts.find((a) => a.name === old)?.class === 'liability';
      return create({
        name: old,
        class: debt ? 'liability' : 'asset',
        kind: debt ? 'card' : 'bank',
        archivedAt: new Date(),
      }).id;
    }
    if (found.length !== 1)
      missing.add(
        `account: ${old} -> ${answer}. Write its name in Mullu, "${CLOSED}" or "${NO_ACCOUNT}"`,
      );
    return found[0]?.id ?? null;
  };
  let leftOut = 0;
  const chosen = lines.flatMap((line) => {
    const accountId = accountOf(line.account);
    if (line.type === 'transfer') {
      const otherId = accountOf(line.toAccount);
      // With one side unknown it would be neither a transfer nor spending.
      if (!accountId || !otherId || accountId === otherId) {
        leftOut++;
        return [];
      }
      return [{ ...line, answer: '', accountId, otherId }];
    }
    const answer = answerFor(line, answers);
    if (answer?.toLowerCase() === LEAVE_OUT.toLowerCase()) {
      leftOut++;
      return [];
    }
    const investment = TO_ACCOUNT.exec(answer ?? '')?.[1]?.trim();
    if (investment) {
      const [known, ...more] = named(investment);
      if (more.length) missing.add(`account: ${investment} is there more than once`);
      const fund = (known ?? create({ name: investment, class: 'asset', kind: 'investment' })).id;
      if (!accountId || accountId === fund) {
        leftOut++;
        return [];
      }
      // Money put in goes to the investment. Income, or money returned, comes from it.
      const out = (line.type === 'expense') === line.amount > 0n;
      return [
        {
          ...line,
          type: 'transfer' as const,
          answer: '',
          amount: line.amount < 0n ? -line.amount : line.amount,
          accountId: out ? accountId : fund,
          otherId: out ? fund : accountId,
        },
      ];
    }
    const otherId = answer && categoryOf(line.type, answer);
    if (!otherId) {
      missing.add(
        answer
          ? `${line.type}: ${line.category} -> ${answer}`
          : `${line.type}: ${line.category}, "${line.name}" has no answer`,
      );
      return [];
    }
    return [{ ...line, answer, accountId, otherId }];
  });
  if (missing.size) {
    const used = new Set(chosen.flatMap((l) => [l.accountId, l.otherId]));
    const free = holders.filter((a) => !used.has(a.id)).map((a) => a.name);
    const hint =
      free.length && [...missing].some((m) => m.startsWith('account:'))
        ? `\nAccounts in Mullu that nothing goes to yet: ${free.join(', ')}`
        : '';
    throw new Error(
      `Not found in this budget, or not clear:\n  ${[...missing].join('\n  ')}${hint}`,
    );
  }

  const items = await tx.select().from(s.importItem).where(eq(s.importItem.source, HISTORY));
  const known = new Set(items.map((item) => item.externalId));
  const fresh = chosen
    .filter((line) => !known.has(line.externalId))
    .map((line) => ({ ...line, id: randomUUID() }));

  const mine = await tx
    .select({
      date: s.transaction.localDate,
      name: s.transaction.description,
      class: s.account.class,
      amount: s.posting.amount,
    })
    .from(s.transaction)
    .innerJoin(s.posting, eq(s.posting.transactionId, s.transaction.id))
    .innerJoin(s.account, eq(s.account.id, s.posting.accountId))
    .where(
      and(
        eq(s.transaction.status, 'posted'),
        ne(s.transaction.source, HISTORY),
        inArray(s.account.class, ['expense', 'income']),
      ),
    );
  const same = new Set(
    fresh.map((l) => [l.date, l.type, l.type === 'income' ? -l.amount : l.amount].join('|')),
  );
  const repeated = mine
    .filter((r) => same.has([r.date, r.class, r.amount].join('|')))
    .map((r) => `${r.date} ${formatMinor(r.amount < 0n ? -r.amount : r.amount)} ${r.name}`.trim());

  if (fresh.length) {
    const currency = plan.baseCurrency;
    if (created.length) await tx.insert(s.account).values(created);
    const before = await accountBalances(tx);
    const funds = new Set(created.filter((a) => a.kind === 'investment').map((a) => a.id));
    const none = await systemAccount(tx, workspaceId, 'no-account', 'No account', currency);
    const opening = await systemAccount(tx, workspaceId, 'opening', 'Opening balances', currency);
    const batchId = randomUUID();
    await tx.insert(s.importBatch).values({
      id: batchId,
      workspaceId,
      source: HISTORY,
      exportId: plan.exportId,
      summary: { transactions: fresh.length },
    });
    if (created.length)
      await tx.insert(s.importItem).values(
        created.map((a) => ({
          workspaceId,
          source: HISTORY,
          externalId: `account:${a.id}`,
          batchId,
          entity: 'account',
          entityId: a.id,
          contentHash: a.name,
        })),
      );
    for (let i = 0; i < fresh.length; i += 1000) {
      const some = fresh.slice(i, i + 1000);
      await tx.insert(s.transaction).values(
        some.map((l) => ({
          id: l.id,
          workspaceId,
          type: l.type,
          localDate: l.date,
          occurredAt: l.occurredAt,
          // Records of one day are listed in the order they were made.
          createdAt: l.occurredAt,
          description: l.name,
          // Where it was paid from, when it has no account here.
          note: l.accountId ? null : l.account || null,
          source: HISTORY,
        })),
      );
      await tx.insert(s.posting).values(
        some.flatMap((l) => {
          const amount = l.type === 'income' ? -l.amount : l.amount;
          const line = { workspaceId, transactionId: l.id, currency };
          return [
            { ...line, accountId: l.otherId, amount },
            { ...line, accountId: l.accountId ?? none, amount: -amount },
          ];
        }),
      );
      await tx.insert(s.importItem).values(
        some.map((l) => ({
          workspaceId,
          source: HISTORY,
          externalId: l.externalId,
          batchId,
          entity: 'transaction',
          entityId: l.id,
          contentHash: createHash('sha256')
            .update([l.date, l.type, l.category, l.name, l.amount].join('|'))
            .digest('hex'),
        })),
      );
    }
    const now = new Map((await accountBalances(tx)).map((b) => [b.id, b.balance]));
    const empty = [...funds].filter((id) => now.get(id)! <= 0n);
    if (empty.length)
      await tx
        .update(s.account)
        .set({ archivedAt: new Date() })
        .where(inArray(s.account.id, empty));
    for (const { id: accountId, balance } of before) {
      const added = now.get(accountId)! - balance;
      // A new investment holds what was put in, but never less than nothing.
      if (added === 0n || (funds.has(accountId) && added > 0n)) continue;
      const id = randomUUID();
      const line = { workspaceId, transactionId: id, currency };
      await tx.insert(s.transaction).values({
        id,
        workspaceId,
        type: 'opening',
        localDate: fresh.reduce((min, l) => (l.date < min ? l.date : min), fresh[0]!.date),
        occurredAt: new Date(),
        description: '',
        source: HISTORY,
      });
      await tx.insert(s.posting).values([
        { ...line, accountId, amount: -added },
        { ...line, accountId: opening, amount: added },
      ]);
      await tx.insert(s.importItem).values({
        workspaceId,
        source: HISTORY,
        externalId: `opening:${id}`,
        batchId,
        entity: 'transaction',
        entityId: id,
        contentHash: String(added),
      });
    }
    const kept = before.filter((b) => !funds.has(b.id));
    if (changedBalances(kept, await accountBalances(tx)).length)
      throw new Error('A balance changed. Nothing was saved');
  }
  return {
    created: fresh.length ? created.map((a) => a.name) : [],
    added: fresh.length,
    known: chosen.length - fresh.length,
    leftOut,
    transfers: chosen.filter((l) => l.type === 'transfer').length,
    totals: [
      ...Map.groupBy(
        chosen.filter((l) => l.type !== 'transfer'),
        (l) => `${l.type}|${l.answer.toLowerCase()}`,
      ).values(),
    ]
      .map((own) => ({
        category: own[0]!.answer,
        type: own[0]!.type,
        records: own.length,
        total: sum(own.map((l) => l.amount)),
      }))
      .sort((a, b) => a.type.localeCompare(b.type) || (a.total < b.total ? 1 : -1)),
    repeated,
  };
}

async function systemAccount(
  tx: Tx,
  workspaceId: string,
  systemKey: string,
  name: string,
  currency: string,
): Promise<string> {
  const { account } = schema;
  await tx
    .insert(account)
    .values({ workspaceId, systemKey, currency, class: 'equity', kind: 'system', name })
    .onConflictDoNothing();
  const [found] = await tx
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.systemKey, systemKey), eq(account.currency, currency)));
  return found!.id;
}

type Balances = Awaited<ReturnType<typeof accountBalances>>;
const changedBalances = (before: Balances, after: Balances): string[] => {
  const now = new Map(after.map((b) => [b.id, b.balance]));
  return before.filter((b) => now.has(b.id) && now.get(b.id) !== b.balance).map((b) => b.name);
};

/**
 * Takes out everything the import brought, and nothing else. A balance changes only if one of
 * those records was deleted in the app since.
 */
export async function removeHistory(tx: Tx): Promise<{ removed: number; changed: string[] }> {
  const s = schema;
  const before = await accountBalances(tx);
  const items = await tx.select().from(s.importItem).where(eq(s.importItem.source, HISTORY));
  const idsOf = (entity: string) =>
    items.filter((item) => item.entity === entity).map((item) => item.entityId);
  const ids = idsOf('transaction');
  const linked = await tx.select({ id: s.occurrence.transactionId }).from(s.occurrence);
  if (linked.some((o) => o.id && ids.includes(o.id)))
    throw new Error('An imported record belongs to a recurring payment. Delete that payment first');
  await tx.delete(s.importItem).where(eq(s.importItem.source, HISTORY));
  await tx.delete(s.importBatch).where(eq(s.importBatch.source, HISTORY));
  for (let i = 0; i < ids.length; i += 1000) {
    const some = ids.slice(i, i + 1000);
    // What was paid for one of them stays, as less spending in the same category.
    await tx
      .update(s.transaction)
      .set({ paysBack: null })
      .where(inArray(s.transaction.paysBack, some));
    await tx.delete(s.posting).where(inArray(s.posting.transactionId, some));
    await tx.delete(s.transaction).where(inArray(s.transaction.id, some));
  }
  // What it created goes too, unless it is in use by now.
  const made = idsOf('account');
  if (made.length) {
    const { account: a, accountImage, budget, posting, ruleVersion } = s;
    const child = alias(a, 'child');
    await tx.delete(accountImage).where(inArray(accountImage.accountId, made));
    await tx.delete(a).where(
      and(
        inArray(a.id, made),
        notExists(tx.select().from(posting).where(eq(posting.accountId, a.id))),
        notExists(tx.select().from(budget).where(eq(budget.categoryId, a.id))),
        notExists(tx.select().from(child).where(eq(child.parentId, a.id))),
        notExists(
          tx
            .select()
            .from(ruleVersion)
            .where(
              or(
                eq(ruleVersion.accountId, a.id),
                eq(ruleVersion.categoryId, a.id),
                sql`strpos(${ruleVersion.charges}::text, ${a.id}::text) > 0`,
              ),
            ),
        ),
      ),
    );
  }
  return {
    removed: ids.length,
    changed: changedBalances(before, await accountBalances(tx)),
  };
}
