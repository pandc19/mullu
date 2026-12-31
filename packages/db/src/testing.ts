import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { connect, inWorkspace } from './client.ts';
import { runMigrations } from './migrate.ts';
import { workspace } from './schema.ts';

const testUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://mullu_app:mullu_dev_password@localhost:5432/mullu-test';

/** Rebuilds a database from the migrations. Refuses any not named *-test or *-e2e. */
export async function freshTestDatabase(url = testUrl) {
  const name = new URL(url).pathname.slice(1);
  if (!/-(test|e2e)$/.test(name))
    throw new Error(`Refusing to wipe "${name}": not a test database`);
  const connection = connect(url);
  await connection.db.execute(
    sql.raw(
      'drop schema public cascade; create schema public; drop schema if exists drizzle cascade; drop schema if exists auth cascade',
    ),
  );
  await runMigrations(url);
  return connection;
}

export async function newWorkspace(
  db: ReturnType<typeof connect>['db'],
  name = 'Test',
): Promise<string> {
  const id = randomUUID();
  await inWorkspace(db, id, (tx) =>
    tx.insert(workspace).values({ id, name, baseCurrency: 'USD', timeZone: 'America/Guayaquil' }),
  );
  return id;
}
