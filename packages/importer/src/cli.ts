import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { formatMinor, timeline } from '@mullu/core';
import {
  accountBalances,
  connect,
  inWorkspace,
  monthlyTotals,
  runMigrations,
  schema,
} from '@mullu/db';
import { planBalances, planBudgetImport, SOURCE } from './budget-app.ts';
import { savePlan } from './save.ts';
import { readWorkbook } from './workbook.ts';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { commit: { type: 'boolean', default: false }, workspace: { type: 'string' } },
});
const path = positionals.find((p) => p !== '--');
if (!path) {
  console.error('Usage: pnpm import:budget <file.xlsx> [--commit] [--workspace <id>]');
  process.exit(1);
}

const plan = planBudgetImport(readWorkbook(path));
const row = (label: string, value: string) =>
  console.log(`  ${label.padEnd(44)} ${value.padStart(14)}`);

console.log(
  `Export of ${plan.exportedOn}: ${plan.transactions.length} transactions, ${plan.rules.length} recurring payments`,
);
console.log('\nBalances');
for (const b of planBalances(plan)) row(b.name, formatMinor(b.balance));
console.log('\nRecurring payments');
for (const { rule, nameIsGuess } of plan.rules) {
  const entries = timeline(rule, plan.exportedOn);
  const count = (status: string) => entries.filter((e) => e.status === status).length;
  const state = rule.pauses.some((p) => p.toSeq === null) ? 'stopped' : 'active';
  row(`${rule.name}${nameIsGuess ? ' (confirm name)' : ''}`, state);
  console.log(
    `      ${count('posted')} recorded, ${count('skipped')} skipped, ${count('pending')} pending, ${rule.versions.length} price or term version(s)`,
  );
}
for (const [title, list] of [
  ['Notes', plan.notes],
  ['Problems', plan.problems],
] as const) {
  if (list.length) console.log(`\n${title}\n${list.map((x) => `  - ${x}`).join('\n')}`);
}
if (plan.problems.length) process.exit(1);
if (!values.commit) {
  console.log('\nDry run: nothing was saved. Add --commit to save.');
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
await runMigrations(url);
const { db, close } = connect(url);
try {
  const workspaceId = values.workspace ?? randomUUID();
  await inWorkspace(db, workspaceId, async (tx) => {
    if (!values.workspace) {
      await tx.insert(schema.workspace).values({
        id: workspaceId,
        name: 'Personal',
        baseCurrency: plan.baseCurrency,
        timeZone: plan.timeZone,
      });
    }
    const { added, changed } = await savePlan(tx, workspaceId, plan);
    // Compare what the database says with the plan before anything is committed.
    const items = new Map(
      (await tx.select().from(schema.importItem)).map((i) => [
        `${i.source}/${i.externalId}`,
        i.entityId,
      ]),
    );
    const saved = new Map((await accountBalances(tx)).map((b) => [b.id, b.balance]));
    const wrong = planBalances(plan).filter(
      (b) => saved.get(items.get(`${SOURCE}/account:${b.ref}`)!) !== b.balance,
    );
    if (wrong.length && !changed.length)
      throw new Error(`Balances differ after saving: ${wrong.map((w) => w.name).join(', ')}`);
    console.log('\nMonth        income    spending');
    for (const m of await monthlyTotals(tx))
      console.log(
        `${m.month} ${formatMinor(m.income).padStart(11)} ${formatMinor(m.spending).padStart(11)}`,
      );
    console.log('\nSaved', added);
    if (wrong.length)
      console.log(
        `Balances that differ because of later edits: ${wrong.map((w) => w.name).join(', ')}`,
      );
    if (changed.length)
      console.log(
        `Changed in the old app since the last import, not updated:\n${changed.map((c) => `  - ${c}`).join('\n')}`,
      );
  });
  console.log(`Workspace ${workspaceId} (use --workspace with this id next time)`);
} finally {
  await close();
}
