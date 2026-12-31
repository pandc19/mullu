import type { Category, LedgerRecord } from '@mullu/schemas';

/** Applies one key of the keypad to the typed amount. */
export function press(amount: string, key: string): string {
  if (key === 'del') return amount.slice(0, -1);
  if (key === '.') return amount.includes('.') ? amount : `${amount || '0'}.`;
  const [units = '', cents] = amount.split('.');
  if (cents === undefined ? units.length >= 7 : cents.length >= 2) return amount;
  return amount === '0' ? key : amount + key;
}

/** The expenses recorded most often lately, ready to repeat with one tap. */
export function usual(recent: LedgerRecord[], limit = 4): LedgerRecord[] {
  const groups = new Map<string, { record: LedgerRecord; times: number }>();
  for (const record of recent) {
    if (record.type !== 'expense' || record.recurring || !record.categoryId) continue;
    if (BigInt(record.amount) <= 0n) continue;
    const key = [record.name.toLowerCase(), record.categoryId, record.amount].join('|');
    const group = groups.get(key);
    if (group) group.times++;
    else groups.set(key, { record, times: 1 });
  }
  return [...groups.values()]
    .sort((a, b) => b.times - a.times)
    .slice(0, limit)
    .map((group) => group.record);
}

/** Main categories, the most used first. Their subcategories count. */
export function mainCategories(categories: Category[], type: Category['type']): Category[] {
  const uses = (main: Category) =>
    categories
      .filter((c) => c.id === main.id || c.parentId === main.id)
      .reduce((sum, c) => sum + c.records, 0);
  return categories
    .filter((c) => c.type === type && !c.parentId && !c.hidden)
    .map((c) => ({ c, uses: uses(c) }))
    .sort((a, b) => b.uses - a.uses)
    .map(({ c }) => c);
}
