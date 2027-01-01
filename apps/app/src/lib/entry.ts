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
    if (record.type !== 'expense' || record.ruleId || !record.categoryId) continue;
    if (BigInt(record.amount) <= 0n) continue;
    const key = [record.name.toLowerCase(), record.categoryId, record.total].join('|');
    const group = groups.get(key);
    if (group) group.times++;
    else groups.set(key, { record, times: 1 });
  }
  return [...groups.values()]
    .sort((a, b) => b.times - a.times)
    .slice(0, limit)
    .map((group) => group.record);
}

/** Where the fee of a transfer goes, unless the user has no such category any more. */
export const feeCategoryOf = (categories: Category[]) =>
  categories.find((c) => c.starterKey === 'fees') ?? mainCategories(categories, 'expense')[0];

/** Where the tax and the cost that come with an expense go. */
export const chargeCategories = (categories: Category[]) => ({
  tax: (categories.find((c) => c.starterKey === 'digitalTax') ?? feeCategoryOf(categories))?.id,
  cost: feeCategoryOf(categories)?.id,
});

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

/** What to ask in the note: who it was, when somebody paid their part. */
export const noteText = (category: Category | undefined) =>
  category?.starterKey === 'paidBack'
    ? ({ label: 'add.who', placeholder: 'add.whoPlaceholder' } as const)
    : ({ label: 'add.note', placeholder: 'add.notePlaceholder' } as const);

/** Where money from others goes until it is for one expense. */
export const paidByOthers = (categories: Category[]) =>
  categories.find((c) => c.starterKey === 'paidBack') ??
  categories.find((c) => c.type === 'income' && !c.parentId && !c.hidden);
