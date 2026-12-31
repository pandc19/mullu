/*
 * Loads a file downloaded from Mullu into another database.
 *   pnpm backup:restore <file.xlsx>              checks the file and shows the balances
 *   pnpm backup:restore <file.xlsx> --commit     saves it
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { formatMinor } from '@mullu/core';
import { accountBalances, connect, inWorkspace, runMigrations } from '@mullu/db';
import { readBackup, restoreBackup } from './backup.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { commit: { type: 'boolean', default: false } },
});
const path = positionals.find((p) => p !== '--');
const url = process.env.DATABASE_URL;
if (!path || !url) {
  console.error('Usage: pnpm backup:restore <file.xlsx> [--commit], with DATABASE_URL set');
  process.exit(1);
}
const backup = readBackup(readFileSync(path));
for (const [name, rows] of Object.entries(backup.tables))
  if (rows.length) console.log(`  ${name.padEnd(20)} ${rows.length}`);
if (!values.commit) {
  console.log('\nThe file is complete. Nothing was saved. Add --commit to save.');
  process.exit(0);
}
await runMigrations(url);
const { db, close } = connect(url);
try {
  console.log(`\nDatabase: ${new URL(url).pathname.slice(1)}`);
  const balances = await inWorkspace(db, backup.workspaceId, async (tx) => {
    await restoreBackup(tx, backup);
    return accountBalances(tx);
  });
  for (const b of balances) console.log(`  ${b.name.padEnd(44)} ${formatMinor(b.balance)}`);
  console.log(
    `\nSaved. Now create who signs in:\n  owner:create --workspace ${backup.workspaceId}`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await close();
}
