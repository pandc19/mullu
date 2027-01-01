import { testApi } from '@mullu/api/testing';
import { newId } from '@mullu/core';
import { inWorkspace, schema } from '@mullu/db';
import { freshTestDatabase } from '@mullu/db/testing';
import { planBudgetImport, readWorkbook, savePlan } from '@mullu/importer';
import { backupTables, readBackup, restoreBackup } from '@mullu/importer/backup';
import { sampleExport } from '@mullu/importer/testing';
import type { Tx } from '@mullu/db';
import { sql } from 'drizzle-orm';
import type { AnyPgTable } from 'drizzle-orm/pg-core';
import * as XLSX from 'xlsx';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let connection: Awaited<ReturnType<typeof freshTestDatabase>>;
beforeAll(async () => {
  connection = await freshTestDatabase();
});
afterAll(() => connection.close());

/** Every row of the budget, in an order that does not depend on when it was saved. */
async function everything(tx: Tx) {
  const all: Record<string, string[]> = {};
  for (const [name, table] of Object.entries(backupTables)) {
    const rows = await tx.select().from(table as AnyPgTable);
    all[name] = rows
      .map((row) =>
        JSON.stringify(row, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)),
      )
      .sort();
  }
  return all;
}

describe('the downloaded file', () => {
  it('has every table of a budget', async () => {
    const { rows } = await connection.db.execute(
      sql`select table_name from information_schema.columns
          where table_schema = 'public' and column_name = 'workspace_id'`,
    );
    const tables = rows.map((row) => row['table_name'] as string).sort();
    // Who can sign in is not part of a budget.
    expect(
      ['member', ...Object.keys(backupTables)].filter((t) => t !== 'workspace').sort(),
    ).toEqual(tables);
  });

  it('brings back everything, to the cent, where the budget does not exist', async () => {
    const { db } = connection;
    const api = testApi(db);
    const me = await api.person('Saver');
    const { workspace, categories, today } = await me.book();
    const ws = workspace.id;
    await inWorkspace(db, ws, (tx) => savePlan(tx, ws, planBudgetImport(sampleExport())));
    // The largest picture, one record without a name and another in the trash.
    const image = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.alloc(40_957, 7)]);
    const { accounts } = await me.book();
    const accountId = accounts[0]!.id;
    await me.book('PATCH', `/accounts/${accountId}`, { image: image.toString('base64') });
    const record = (name: string) => ({
      id: newId(),
      type: 'expense',
      amount: '1234',
      date: today,
      name,
      accountId,
      categoryId: categories.find((c) => c.starterKey === 'groceries')!.id,
    });
    await me.book('POST', '/records', record(''));
    const trashed = record('=1+1');
    await me.book('POST', '/records', trashed);
    await me.book('POST', `/records/${trashed.id}/delete`);

    const tax = categories.find((c) => c.starterKey === 'digitalTax')!.id;
    await me.book('POST', '/rules', {
      id: newId(),
      change: newId(),
      repeat: 'month:1',
      auto: true,
      record: { ...record('Music'), amount: '1000', charges: [{ categoryId: tax, rate: 1500 }] },
    });

    const dinner = { ...record('Dinner'), amount: '2000' };
    await me.book('POST', '/records', dinner);
    const part = { ...record('Alex'), type: 'income', amount: '700', paysBack: dinner.id };
    await me.book('POST', '/records', part);

    const { id, date, amount, name, accountId: into, categoryId } = { ...part, id: newId() };
    const payer = {
      id: newId(),
      since: today.slice(0, 7),
      amount,
      name,
      accountId: into,
      categoryId,
    };
    await me.book('POST', '/payers', { ...payer, paid: { record: id, date } });

    const shares = ['Alex', 'Kim'].map((name) => ({ id: newId(), name, amount: '300' }));
    await me.book('PUT', `/records/${dinner.id}/shares`, { shares });
    await me.book('POST', '/owed/pay', {
      date: today,
      accountId,
      payments: [{ record: newId(), share: shares[0]!.id, amount: '300' }],
    });

    const savings = { id: newId(), name: 'Goals', kind: 'savings', balance: '100' };
    await me.book('POST', '/accounts', savings);
    await me.book('POST', '/goals', {
      id: newId(),
      name: 'Trip',
      target: '5000',
      accountId: savings.id,
      by: today.slice(0, 7),
    });

    const visa = { id: newId(), name: 'Visa', kind: 'card', balance: '0' };
    await me.book('POST', '/accounts', visa);
    await me.book('POST', '/records', {
      ...record('Laptop'),
      amount: '60000',
      accountId: visa.id,
      installments: {
        id: newId(),
        count: 6,
        monthly: '10800',
        first: today.slice(0, 7),
        categoryId: tax,
      },
    });

    const response = await me.call('GET', '/export?language=es');
    expect(response.status).toBe(200);
    const file = new Uint8Array(await response.arrayBuffer());

    // What a person sees when opening it.
    const dir = mkdtempSync(join(tmpdir(), 'mullu-'));
    writeFileSync(join(dir, 'a.xlsx'), file);
    const sheets = readWorkbook(join(dir, 'a.xlsx'));
    rmSync(dir, { recursive: true });
    expect(Object.keys(sheets).filter((name) => !name.startsWith('_'))).toEqual([
      'Registros',
      'Cuentas',
    ]);
    expect(sheets['Registros']!.filter((r) => r['Monto'] === 12.34)).toMatchObject([
      { Categoría: 'Comida', Subcategoría: 'Supermercado', Nombre: null, Eliminado: null },
      { Nombre: '=1+1', Eliminado: 'Sí' },
    ]);

    expect(sheets['Registros']!.find((r) => r['Nombre'] === 'Music')).toMatchObject({
      Monto: 10,
      'Impuesto o comisión': 1.5,
    });

    const before = await inWorkspace(db, ws, everything);
    expect(before['account_image']).toHaveLength(1);
    expect(before['occurrence']!.length).toBeGreaterThan(5);
    const backup = readBackup(file);
    expect(backup.workspaceId).toBe(ws);
    const restore = () => inWorkspace(db, ws, (tx) => restoreBackup(tx, backup));
    await expect(restore()).rejects.toThrow('already exists');
    await inWorkspace(db, ws, (tx) => tx.delete(schema.workspace));
    await restore();
    expect(await inWorkspace(db, ws, everything)).toEqual(before);
  });

  it('from before there were budgets can still be loaded', async () => {
    const me = await testApi(connection.db).person('Early');
    const response = await me.call('GET', '/export?language=en');
    const book = XLSX.read(new Uint8Array(await response.arrayBuffer()));
    book.SheetNames = book.SheetNames.filter((name) => name !== '_budget');
    delete book.Sheets['_budget'];
    book.Workbook!.Sheets = book.Workbook!.Sheets!.filter((sheet) => sheet.name !== '_budget');
    const old = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    expect(readBackup(old).tables['budget']).toEqual([]);
  });

  it('refuses a file that is not whole', () => {
    expect(() => readBackup(new TextEncoder().encode('a,b\n1,2'))).toThrow('not a complete');
  });
});
