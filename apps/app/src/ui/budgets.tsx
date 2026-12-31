import { formatMinor, parseMinor, sum } from '@mullu/core';
import type { BudgetTotal, Spending } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { part } from '../lib/chart';
import { mainCategories } from '../lib/entry';
import { money, useText } from '../lib/text';
import { Bar } from './charts';
import { AmountRow, Button, Sheet, Text } from './kit';

/** "$45.00 left", or "$5.00 over". */
export function useLeft() {
  const { t } = useText();
  const { book } = useBook();
  const currency = book.workspace.currency;
  return (left: string) => {
    const cents = BigInt(left);
    return cents < 0n
      ? t('budget.over', money(-cents, currency))
      : t('budget.left', money(cents, currency));
  };
}

/** Every budget of the month as one bar. */
export function BudgetSummary({ budget }: { budget: BudgetTotal }) {
  const { t } = useText();
  const { book } = useBook();
  const left = useLeft();
  const currency = book.workspace.currency;
  return (
    <View style={{ gap: 6 }}>
      <Text look="bold">{left(budget.left)}</Text>
      <Bar size={part(budget.spent, budget.limit)} full={BigInt(budget.left) < 0n} />
      <Text look="small">
        {t('budget.ofAll', money(budget.spent, currency), money(budget.limit, currency))}
      </Text>
    </View>
  );
}

/** All budgets on one form, so setting them up is a single visit. */
export function BudgetSheet({ now, onClose }: { now: Spending; onClose: () => void }) {
  const { t, category: nameOf } = useText();
  const { book, change, saving } = useBook();
  const before = new Map(now.categories.map((c) => [c.id, c.limit]));
  const list = mainCategories(book.categories, 'expense');
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      list.flatMap(({ id }) => {
        const limit = before.get(id);
        return limit ? [[id, formatMinor(BigInt(limit)).replace(/,|\.00$/g, '')]] : [];
      }),
    ),
  );
  // Empty or zero: no budget. Undefined: not an amount.
  const read = (id: string) => {
    const text = typed[id]?.trim();
    if (!text) return null;
    const cents = parseMinor(text);
    return cents === 0n ? null : cents;
  };
  const values = list.map(({ id }) => ({ id, cents: read(id) }));
  const wrong = values.some(({ cents }) => cents === undefined);
  const changed = values.filter(
    ({ id, cents }) => String(cents) !== String(before.get(id) ?? null),
  );

  const save = async () => {
    const send = (amount: (c: (typeof changed)[number]) => string | null, message: string) => ({
      body: { budgets: changed.map((c) => ({ categoryId: c.id, amount: amount(c) })) },
      message,
    });
    const next = send((c) => (c.cents ? String(c.cents) : null), t('budget.saved'));
    const back = send((c) => before.get(c.id) ?? null, t('rules.undone'));
    const undo = () => void change('PUT', '/budgets', back.body, { message: back.message });
    if (await change('PUT', '/budgets', next.body, { message: next.message, undo })) onClose();
  };

  return (
    <Sheet title={t('spending.budgets')} detail={t('budget.hint')} onClose={onClose}>
      <View>
        {list.map((c) => (
          <AmountRow
            key={c.id}
            label={nameOf(c)}
            value={typed[c.id] ?? ''}
            wrong={read(c.id) === undefined}
            onChangeText={(text) => setTyped({ ...typed, [c.id]: text })}
          />
        ))}
      </View>
      <Text look="bold">
        {t(
          'budget.total',
          money(sum(values.map(({ cents }) => cents ?? 0n)), book.workspace.currency),
        )}
      </Text>
      <Button onPress={() => void save()} disabled={saving || wrong || !changed.length}>
        {t('save')}
      </Button>
      <Text look="small">{t('budget.fromNow')}</Text>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
