import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

export function connect(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  return { db: drizzle(pool, { schema }), pool, close: () => pool.end() };
}

export type Database = ReturnType<typeof connect>['db'];
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** The workspaces a signed-in person belongs to, oldest first. */
export function workspacesOf(db: Database, userId: string): Promise<string[]> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    const rows = await tx
      .select({ id: schema.member.workspaceId })
      .from(schema.member)
      .where(eq(schema.member.userId, userId))
      .orderBy(schema.member.createdAt);
    return rows.map((row) => row.id);
  });
}

/**
 * Runs work inside one workspace. This is the only way to reach tenant data: without it,
 * row-level security shows no rows. The setting ends with the database transaction.
 */
export function inWorkspace<T>(
  db: Database,
  workspaceId: string,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.workspace_id', ${workspaceId}, true)`);
    return work(tx);
  });
}
