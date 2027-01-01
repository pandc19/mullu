import { formatMinor, parseMinor, roundUp, sum } from '@mullu/core';
import type { BudgetTotal, Spending } from '@mullu/schemas';
import { canSetAside } from '@mullu/schemas';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useBook, useSpending } from '../lib/book';
import { monthToAverage, part } from '../lib/chart';
import { mainCategories } from '../lib/entry';
import { money, useText } from '../lib/text';
import { Bar } from './charts';
import { AmountRow, Button, Sheet, Text } from './kit';
import { useColors } from './theme';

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

const typedFrom = (cents: bigint) => formatMinor(cents).replace(/,|\.00$/g, '');

/** All budgets on one form, so setting them up is a single visit. Averages help to choose. */
export function BudgetSheet({
  now,
  averagesOf,
  onClose,
}: {
  now: Spending;
  /** A month of the year whose averages are shown. */
  averagesOf?: string;
  onClose: () => void;
}) {
  const { t, category: nameOf } = useText();
  const { book, change, saving } = useBook();
  const colors = useColors();
  const before = new Map([
    ...now.categories.map((c) => [c.id, c.limit] as const),
    ...(now.aside?.accounts ?? []).map((a) => [a.id, a.planned] as const),
  ]);
  const list = mainCategories(book.categories, 'expense');
  const places = book.accounts.filter((a) => !a.hidden && canSetAside(a.kind));
  // What the goals of an account with a date ask for.
  const forGoals = (accountId: string) =>
    sum(book.goals.filter((g) => g.accountId === accountId).map((g) => BigInt(g.monthly ?? 0)));
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      [...places, ...list].flatMap(({ id }) => {
        const limit = before.get(id);
        return limit ? [[id, typedFrom(BigInt(limit))]] : [];
      }),
    ),
  );
  const totalOf = (some: { id: string }[]) =>
    sum(some.map(({ id }) => values.find((v) => v.id === id)?.cents ?? 0n));
  const year = averagesOf ?? monthToAverage(book.today, now.first);
  const averages = useSpending(year).data?.averages;
  const usual = new Map(
    (averages?.categories ?? []).flatMap(({ id, average }) =>
      BigInt(average) > 0n ? [[id, BigInt(average)]] : [],
    ),
  );
  const withAverage = list.filter(({ id }) => usual.has(id));
  const empty = withAverage.filter(({ id }) => !typed[id]?.trim());
  const fill = (some: typeof list) =>
    setTyped({
      ...typed,
      ...Object.fromEntries(some.map(({ id }) => [id, typedFrom(roundUp(usual.get(id)!))])),
    });
  // Empty or zero: no budget. Undefined: not an amount.
  const read = (id: string) => {
    const text = typed[id]?.trim();
    if (!text) return null;
    const cents = parseMinor(text);
    return cents === 0n ? null : cents;
  };
  const values = [...places, ...list].map(({ id }) => ({ id, cents: read(id) }));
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
        <Text look="heading">{t('aside.title')}</Text>
        <Text look="small">{t(places.length ? 'aside.hint' : 'aside.needsAccount')}</Text>
        {places.map((a) => {
          const goals = forGoals(a.id);
          const words = t('aside.goals', money(goals, a.currency));
          return (
            <AmountRow
              key={a.id}
              label={a.name}
              value={typed[a.id] ?? ''}
              wrong={read(a.id) === undefined}
              hint={
                goals > 0n && (
                  <Pressable
                    role="button"
                    aria-label={`${words}, ${a.name}`}
                    hitSlop={8}
                    onPress={() => setTyped({ ...typed, [a.id]: typedFrom(roundUp(goals)) })}
                  >
                    <Text look="small" style={{ color: colors.action }}>
                      {words}
                    </Text>
                  </Pressable>
                )
              }
              onChangeText={(text) => setTyped({ ...typed, [a.id]: text })}
            />
          );
        })}
      </View>
      <Text look="heading">{t('budget.spend')}</Text>
      {withAverage.length > 0 && (
        <View style={{ alignItems: 'flex-start' }}>
          <Text look="small">{t('average.hint', year.slice(0, 4))}</Text>
          {empty.length > 0 && (
            <Button kind="plain" onPress={() => fill(empty)}>
              {t('average.fill')}
            </Button>
          )}
        </View>
      )}
      <View>
        {list.map((c) => (
          <AmountRow
            key={c.id}
            label={nameOf(c)}
            value={typed[c.id] ?? ''}
            wrong={read(c.id) === undefined}
            hint={
              usual.has(c.id) && (
                <Pressable
                  role="button"
                  aria-label={`${t('average.use', money(usual.get(c.id)!, book.workspace.currency))}, ${nameOf(c)}`}
                  hitSlop={8}
                  onPress={() => fill([c])}
                >
                  <Text look="small" style={{ color: colors.action }}>
                    {t('average.use', money(usual.get(c.id)!, book.workspace.currency))}
                  </Text>
                </Pressable>
              )
            }
            onChangeText={(text) => setTyped({ ...typed, [c.id]: text })}
          />
        ))}
      </View>
      <Text look="bold">{t('budget.total', money(totalOf(list), book.workspace.currency))}</Text>
      {totalOf(places) > 0n && (
        <Text look="bold">{t('aside.total', money(totalOf(places), book.workspace.currency))}</Text>
      )}
      {now.plan && now.plan.income !== '0' && (
        <Text look="bold">
          {t(
            'plan.leaves',
            money(now.plan.income, book.workspace.currency),
            money(
              BigInt(now.plan.income) - totalOf(list) - totalOf(places),
              book.workspace.currency,
            ),
          )}
        </Text>
      )}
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
