import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accountBalances, inWorkspace, schema } from '@mullu/db';
import type { Tx } from '@mullu/db';
import { freshTestDatabase, newWorkspace } from '@mullu/db/testing';

const { account, posting, transaction } = schema;
let connection: Awaited<ReturnType<typeof freshTestDatabase>>;
let ours: string;
let theirs: string;

beforeAll(async () => {
  connection = await freshTestDatabase();
  ours = await newWorkspace(connection.db, 'Ours');
  theirs = await newWorkspace(connection.db, 'Theirs');
});
afterAll(() => connection.close());

const addAccount = async (tx: Tx, workspaceId: string, name: string, currency = 'USD') =>
  (
    await tx
      .insert(account)
      .values({ workspaceId, name, currency, class: 'asset', kind: 'bank' })
      .returning()
  )[0]!.id;

async function record(
  tx: Tx,
  workspaceId: string,
  lines: [accountId: string, amount: bigint, currency?: string][],
) {
  const [row] = await tx
    .insert(transaction)
    .values({ workspaceId, type: 'transfer', localDate: '2026-01-01', description: 'Test' })
    .returning();
  for (const [accountId, amount, currency = 'USD'] of lines) {
    await tx
      .insert(posting)
      .values({ workspaceId, transactionId: row!.id, accountId, amount, currency });
  }
  return row!.id;
}

/** Drizzle wraps database errors, so look at the whole chain. */
async function failure(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    let text = '';
    for (let e = error as Error | undefined; e; e = e.cause as Error | undefined)
      text += `${e.message}\n`;
    return text;
  }
  return 'did not fail';
}

describe('ledger rules', () => {
  it('accepts balanced transactions and ignores voided ones in balances', async () => {
    await inWorkspace(connection.db, ours, async (tx) => {
      const [a, b] = [await addAccount(tx, ours, 'A'), await addAccount(tx, ours, 'B')];
      await record(tx, ours, [
        [a, 500n],
        [b, -500n],
      ]);
      const wrong = await record(tx, ours, [
        [a, 70n],
        [b, -70n],
      ]);
      await tx.update(transaction).set({ status: 'void' }).where(eq(transaction.id, wrong));
      expect((await accountBalances(tx)).map((r) => [r.name, r.balance])).toEqual([
        ['A', 500n],
        ['B', -500n],
      ]);
    });
  });

  it('rejects unbalanced, single and missing postings at commit', async () => {
    const attempt = (lines: (a: string, b: string) => [string, bigint][]) =>
      failure(
        inWorkspace(connection.db, ours, async (tx) => {
          const [a, b] = [await addAccount(tx, ours, 'C'), await addAccount(tx, ours, 'D')];
          await record(tx, ours, lines(a, b));
        }),
      );
    expect(
      await attempt((a, b) => [
        [a, 500n],
        [b, -499n],
      ]),
    ).toContain('do not add up to zero');
    expect(await attempt((a) => [[a, 500n]])).toContain('at least two postings');
    expect(await attempt(() => [])).toContain('at least two postings');
    expect(
      await attempt((a, b) => [
        [a, 0n],
        [b, 0n],
      ]),
    ).toContain('posting_not_zero');
  });

  it('rejects changing or deleting one posting later', async () => {
    const id = await inWorkspace(connection.db, ours, async (tx) =>
      record(tx, ours, [
        [await addAccount(tx, ours, 'E'), 5n],
        [await addAccount(tx, ours, 'F'), -5n],
      ]),
    );
    expect(
      await failure(
        inWorkspace(connection.db, ours, (tx) =>
          tx
            .update(posting)
            .set({ amount: 6n })
            .where(sql`${posting.transactionId} = ${id} and ${posting.amount} = 5`),
        ),
      ),
    ).toContain('do not add up to zero');
    expect(
      await failure(
        inWorkspace(connection.db, ours, (tx) =>
          tx.delete(posting).where(sql`${posting.transactionId} = ${id} and ${posting.amount} = 5`),
        ),
      ),
    ).toContain('at least two postings');
    await inWorkspace(connection.db, ours, (tx) =>
      tx.delete(transaction).where(eq(transaction.id, id)),
    );
  });

  it('rejects a posting in a currency its account does not use', async () => {
    expect(
      await failure(
        inWorkspace(connection.db, ours, async (tx) =>
          record(tx, ours, [
            [await addAccount(tx, ours, 'G'), 5n, 'EUR'],
            [await addAccount(tx, ours, 'H'), -5n, 'EUR'],
          ]),
        ),
      ),
    ).toContain('foreign key');
  });

  it('cannot skip the check by switching workspace before commit', async () => {
    expect(
      await failure(
        inWorkspace(connection.db, ours, async (tx) => {
          const a = await addAccount(tx, ours, 'I');
          await record(tx, ours, [[a, 5n]]);
          await tx.execute(sql`select set_config('app.workspace_id', ${theirs}, true)`);
        }),
      ),
    ).toContain('cannot be checked');
  });
});

describe('workspace isolation', () => {
  it('forces row-level security on every table', async () => {
    const { rows } = await connection.db.execute(sql`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not (
        c.relrowsecurity and c.relforcerowsecurity and exists (select 1 from pg_policy p where p.polrelid = c.oid))`);
    expect(rows).toEqual([]);
  });
  it('runs as a role that cannot bypass it', async () => {
    const { rows } = await connection.db.execute(
      sql`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
    );
    expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });
  it('hides other workspaces, and everything when none is set', async () => {
    await inWorkspace(connection.db, theirs, (tx) => addAccount(tx, theirs, 'Secret'));
    const seen = await inWorkspace(connection.db, ours, (tx) => tx.select().from(account));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((a) => a.workspaceId === ours)).toBe(true);
    expect(await connection.db.select().from(account)).toEqual([]);
    expect(await connection.db.select().from(schema.workspace)).toEqual([]);
  });
  it('refuses to write into, or link to, another workspace', async () => {
    expect(
      await failure(inWorkspace(connection.db, ours, (tx) => addAccount(tx, theirs, 'Intruder'))),
    ).toContain('row-level security');
    const foreign = await inWorkspace(connection.db, theirs, (tx) =>
      addAccount(tx, theirs, 'Theirs'),
    );
    expect(
      await failure(
        inWorkspace(connection.db, ours, async (tx) =>
          record(tx, ours, [
            [await addAccount(tx, ours, 'J'), 5n],
            [foreign, -5n],
          ]),
        ),
      ),
    ).toContain('foreign key');
  });
});
