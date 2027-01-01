import type { Tx } from '@mullu/db';
import { schema } from '@mullu/db';
import type { Column } from 'drizzle-orm';
import { getTableColumns } from 'drizzle-orm';
import type { AnyPgTable } from 'drizzle-orm/pg-core';
import * as XLSX from 'xlsx';
import type { Row } from './workbook.ts';

/*
 * A whole budget in one Excel file. The first sheets are for people. The hidden ones, whose
 * names start with "_", hold every row exactly as it is, and are the only ones read back.
 */

const FORMAT = 'mullu-backup';
const VERSION = 1;
/** Excel allows 32,767 characters in a cell. Pictures need more. */
const CELL = 32_000;

const s = schema;
/** Every table of a budget, in an order that respects their links. People are not included. */
export const backupTables = {
  workspace: s.workspace,
  account: s.account,
  account_image: s.accountImage,
  card_terms: s.cardTerms,
  payer: s.payer,
  goal: s.goal,
  installment_plan: s.installmentPlan,
  transaction: s.transaction,
  posting: s.posting,
  share: s.share,
  installment_purchase: s.installmentPurchase,
  tag: s.tag,
  transaction_tag: s.transactionTag,
  recurring_rule: s.recurringRule,
  rule_version: s.ruleVersion,
  rule_pause: s.rulePause,
  occurrence: s.occurrence,
  budget: s.budget,
  import_batch: s.importBatch,
  import_item: s.importItem,
} satisfies Record<string, AnyPgTable>;

/** Tables that files made by an earlier version don't have. */
const newer = new Set([
  'budget',
  'payer',
  'goal',
  'share',
  'installment_plan',
  'installment_purchase',
]);

export type Cell = string | number | Date | null;
export interface PeopleSheet {
  name: string;
  header: string[];
  rows: Cell[][];
  /** Column widths, in characters. */
  widths: number[];
  /** Columns that hold money. */
  money: number[];
}

function toText(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (typeof value === 'bigint') return value.toString();
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function fromText(text: string, dataType: string): unknown {
  switch (dataType) {
    case 'date':
      return new Date(text);
    case 'bigint':
      return BigInt(text);
    case 'number':
      return Number(text);
    case 'boolean':
      return text === 'true';
    case 'json':
      return JSON.parse(text);
    case 'custom': // Only pictures.
      return Buffer.from(text, 'base64');
    default:
      return text;
  }
}

/** The budget of the current workspace as an .xlsx file. */
export async function writeBackup(tx: Tx, people: PeopleSheet[]): Promise<Buffer> {
  const book = XLSX.utils.book_new();
  for (const { name, header, rows, widths, money } of people) {
    const sheet = XLSX.utils.aoa_to_sheet([header, ...rows], { cellDates: true });
    sheet['!cols'] = widths.map((wch) => ({ wch }));
    for (let r = 1; r <= rows.length; r++) {
      for (const c of money) {
        const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
        if (cell) cell.z = '#,##0.00';
      }
    }
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  const hidden = (name: string, rows: (string | null)[][]) =>
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), `_${name}`);
  hidden('mullu', [
    ['format', FORMAT],
    ['version', String(VERSION)],
  ]);
  for (const [name, table] of Object.entries(backupTables)) {
    const keys = Object.keys(getTableColumns(table));
    const rows = (await tx.select().from(table as AnyPgTable)) as Row[];
    hidden(name, [
      keys,
      ...rows.map((row) =>
        keys.map((key) => (row[key] === null || row[key] === undefined ? null : toText(row[key]))),
      ),
    ]);
  }
  book.Workbook = {
    Sheets: book.SheetNames.map((name) => ({ name, Hidden: name.startsWith('_') ? 1 : 0 })),
  };
  splitLongCells(book);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer;
}

/** Moves what does not fit in a cell to the columns "name+1", "name+2" at the end. */
function splitLongCells(book: XLSX.WorkBook) {
  const sheet = book.Sheets['_account_image']!;
  const rows = XLSX.utils.sheet_to_json<(string | null)[]>(sheet, { header: 1, defval: null });
  const column = rows[0]!.indexOf('data');
  rows[0]!.push('data+1');
  for (const row of rows.slice(1)) {
    const data = row[column]!;
    row[column] = data.slice(0, CELL);
    row.push(data.slice(CELL) || null);
  }
  book.Sheets['_account_image'] = XLSX.utils.aoa_to_sheet(rows);
}

export interface Backup {
  workspaceId: string;
  tables: Record<string, Row[]>;
}

export function readBackup(file: Uint8Array): Backup {
  const book = XLSX.read(file);
  const read = (name: string) => {
    const sheet = book.Sheets[`_${name}`];
    if (!sheet) throw new Error(`This is not a complete Mullu file: "_${name}" is missing`);
    return sheet;
  };
  const about = Object.fromEntries(
    XLSX.utils.sheet_to_json<[string, string]>(read('mullu'), { header: 1 }),
  );
  if (about['format'] !== FORMAT || about['version'] !== String(VERSION))
    throw new Error('This Mullu file is from another version');

  const tables = Object.fromEntries(
    Object.entries(backupTables).map(([name, table]) => {
      if (newer.has(name) && !book.Sheets[`_${name}`]) return [name, []];
      const columns = Object.entries<Column>(getTableColumns(table));
      const rows = XLSX.utils.sheet_to_json<Record<string, string | null>>(read(name), {
        defval: null,
      });
      return [
        name,
        rows.map((row) =>
          Object.fromEntries(
            columns.map(([key, column]) => {
              if (!(key in row)) {
                // A file from before the column existed.
                if (!column.notNull || column.hasDefault) return [key, undefined];
                throw new Error(`"_${name}" has no column "${key}"`);
              }
              const text = row[key];
              // Excel does not tell an empty text from no value.
              if (text === null || text === undefined || text === '')
                return [key, column.notNull ? '' : null];
              return [key, fromText(text + (row[`${key}+1`] ?? ''), column.dataType)];
            }),
          ),
        ),
      ];
    }),
  );
  const workspaces = tables['workspace']!;
  if (workspaces.length !== 1) throw new Error('The file must hold exactly one budget');
  return { workspaceId: workspaces[0]!['id'] as string, tables };
}

/** Saves a backup into a database that does not have that budget. Call it inside its workspace. */
export async function restoreBackup(tx: Tx, { tables }: Backup): Promise<void> {
  const existing = await tx.select({ id: s.workspace.id }).from(s.workspace);
  if (existing.length) throw new Error('That budget already exists here. Nothing was saved');
  for (const [name, table] of Object.entries(backupTables)) {
    // Categories before their subcategories, and expenses before what was paid for them.
    const later = (row: Row) => Number(!!(row['parentId'] ?? row['paysBack']));
    const rows = tables[name]!.toSorted((a, b) => later(a) - later(b));
    for (let i = 0; i < rows.length; i += 1000)
      await tx.insert(table as AnyPgTable).values(rows.slice(i, i + 1000));
  }
}
