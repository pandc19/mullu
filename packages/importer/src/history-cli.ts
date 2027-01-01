/*
 * Brings a year of the old app into a budget in use, to compare with it. Balances don't change.
 *   pnpm import:history <export.xlsx> --year 2026          writes or updates the review file
 *   ... --email <who signs in>                             tries it on DATABASE_URL, saves nothing
 *   ... --email <who signs in> --commit                    saves it
 *   pnpm import:history --email <who signs in> --remove --commit     takes it all out again
 */
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { formatMinor } from '@mullu/core';
import { authSchema, connect, inWorkspace, workspacesOf } from '@mullu/db';
import type { Tx } from '@mullu/db';
import { eq } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import { planBudgetImport } from './budget-app.ts';
import {
  historyLines,
  readAnswers,
  removeHistory,
  reviewRows,
  reviewSheet,
  saveHistory,
} from './history.ts';
import { readWorkbook } from './workbook.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    year: { type: 'string' },
    email: { type: 'string' },
    commit: { type: 'boolean', default: false },
    remove: { type: 'boolean', default: false },
  },
});

/** Thrown to leave the database as it was. */
class NothingSaved extends Error {}

async function inBudget(work: (tx: Tx, workspaceId: string) => Promise<void>) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const { db, close } = connect(url);
  try {
    console.log(`Database: ${new URL(url).pathname.slice(1)}\n`);
    const [person] = await db
      .select({ id: authSchema.user.id })
      .from(authSchema.user)
      .where(eq(authSchema.user.email, values.email!.toLowerCase()));
    const [workspaceId] = person ? await workspacesOf(db, person.id) : [];
    if (!workspaceId) throw new Error('Nobody signs in with that email here');
    await inWorkspace(db, workspaceId, async (tx) => {
      await work(tx, workspaceId);
      if (!values.commit) throw new NothingSaved();
    });
    console.log('\nSaved.');
  } catch (error) {
    if (!(error instanceof NothingSaved)) throw error;
    console.log('\nThis was a trial: nothing was saved. Add --commit to save.');
  } finally {
    await close();
  }
}

async function main() {
  if (values.remove) {
    if (!values.email) throw new Error('--remove needs --email');
    await inBudget(async (tx) => {
      const { removed, changed } = await removeHistory(tx);
      console.log(`${removed} records taken out`);
      if (changed.length) console.log(`These balances change: ${changed.join(', ')}`);
    });
    return;
  }
  const path = positionals.find((p) => p !== '--');
  if (!path || !/^\d{4}$/.test(values.year ?? ''))
    throw new Error(
      'Usage: pnpm import:history <export.xlsx> --year <year> [--email <who signs in>] [--commit]',
    );
  const plan = planBudgetImport(readWorkbook(path));
  const lines = historyLines(plan, values.year!);
  const review = join(dirname(path), `history-${values.year!}.xlsx`);
  const answers = existsSync(review)
    ? readAnswers(Object.values(readWorkbook(review))[0] ?? [])
    : new Map<string, string>();

  if (!values.email) {
    const rows = reviewRows(lines, answers);
    const sheet = XLSX.utils.aoa_to_sheet(reviewSheet(rows));
    sheet['!cols'] = [9, 38, 38, 9, 12, 34].map((wch) => ({ wch }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Review');
    writeFileSync(review, XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
    const empty = rows.filter((r) => !r.goesTo).length;
    console.log(`Export of ${plan.exportedOn}: ${lines.length} records of ${values.year!}`);
    console.log(`Review file: ${review}. ${empty} of ${rows.length} rows without an answer`);
    return;
  }
  await inBudget(async (tx, workspaceId) => {
    const done = await saveHistory(tx, workspaceId, plan, lines, answers);
    for (const { type, category, records, total } of done.totals)
      console.log(
        `  ${type.padEnd(8)} ${category.padEnd(38)} ${String(records).padStart(5)} ${formatMinor(total).padStart(12)}`,
      );
    console.log(
      `\n${done.added} records to add, ${done.known} already there, ${done.leftOut} left out. ${done.transfers} are transfers. No balance you have changes`,
    );
    if (done.created.length) console.log(`New: ${done.created.join(', ')}`);
    if (done.repeated.length)
      console.log(
        `\nAlready in Mullu, so they would count twice:\n  ${done.repeated.join('\n  ')}`,
      );
  });
}

try {
  await main();
} catch (error) {
  // A failed query says what it asked. Why it failed, such as no connection, is its cause.
  const cause = error instanceof Error ? (error.cause as NodeJS.ErrnoException | undefined) : null;
  if (cause) console.error(`${cause.code ?? ''} ${cause.message}`.trim());
  else console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
