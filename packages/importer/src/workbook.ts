import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

export type Row = Record<string, unknown>;
export type Sheets = Record<string, Row[]>;

export function readWorkbook(path: string): Sheets {
  const book = XLSX.read(readFileSync(path));
  return Object.fromEntries(
    book.SheetNames.map((name) => [
      name,
      XLSX.utils.sheet_to_json<Row>(book.Sheets[name]!, { defval: null, raw: true }),
    ]),
  );
}
