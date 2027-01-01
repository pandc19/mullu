import type { Spending } from '@mullu/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useSpending } from '../../lib/book';
import { part } from '../../lib/chart';
import { money, useText } from '../../lib/text';
import { BudgetSheet, BudgetSummary, useLeft } from '../../ui/budgets';
import { BarRow, MonthsChart } from '../../ui/charts';
import { Ask } from '../../ui/guide';
import { Button, Chip, Heading, Page, Text, Wrap } from '../../ui/kit';
import { LoadError, MonthBar } from '../../ui/month';
import { Empty } from '../../ui/records';

const views = ['budgets', 'categories', 'year'] as const;
type View_ = (typeof views)[number];

/** Three questions, one at a time: what is left, where it went, and how the year is going. */
export default function SpendingScreen() {
  const { t } = useText();
  const { book } = useBook();
  const params = useLocalSearchParams<{ view?: string; month?: string }>();
  const current = book.today.slice(0, 7);
  const [view, setView] = useState<View_>(
    views.find((v) => v === params.view) ?? (book.budget ? 'budgets' : 'categories'),
  );
  const [month, setMonth] = useState(params.month ?? current);
  const { data, error, refetch } = useSpending(month);
  return (
    <Page>
      <Heading title={t('spending.title')} back="/home" />
      <Wrap label={t('spending.title')}>
        {views.map((v) => (
          <Chip key={v} on={v === view} onPress={() => setView(v)}>
            {t(`spending.${v}`)}
          </Chip>
        ))}
      </Wrap>
      <View style={{ height: 14 }} />
      <MonthBar
        month={month}
        first={data?.first}
        byYear={view === 'year'}
        onMove={setMonth}
        detail={
          view === 'categories' && (
            <Text look="small">
              {data
                ? `${t('spending.spent')} ${money(data.total.spending, book.workspace.currency)}`
                : ' '}
            </Text>
          )
        }
      />
      <View style={{ height: 10 }} />
      {data ? (
        view === 'budgets' ? (
          <Budgets data={data} />
        ) : view === 'categories' ? (
          <Categories data={data} />
        ) : (
          <Year data={data} onPick={setMonth} onOpen={() => setView('categories')} month={month} />
        )
      ) : error ? (
        <LoadError onRetry={() => void refetch()} />
      ) : null}
    </Page>
  );
}

function useOpen(month: string) {
  const router = useRouter();
  return (id: string) => router.navigate({ pathname: '/spending/[id]', params: { id, month } });
}

function Budgets({ data }: { data: Spending }) {
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const left = useLeft();
  const open = useOpen(data.month);
  const [editing, setEditing] = useState(false);
  const currency = book.workspace.currency;
  const now = data.month === book.today.slice(0, 7);
  // The one closest to its limit first.
  const used = (c: { spent: string; limit: string | null }) => Number(c.spent) / Number(c.limit);
  const list = data.categories.filter((c) => c.limit !== null).sort((a, b) => used(b) - used(a));
  return (
    <>
      {data.budget ? (
        <>
          <BudgetSummary budget={data.budget} />
          <View style={{ height: 12 }} />
          {list.map((c) => (
            <BarRow
              key={c.id}
              title={nameOf(book.categories.find((x) => x.id === c.id))}
              end={left(c.left!)}
              detail={t('budget.of', money(c.spent, currency), money(c.limit!, currency))}
              size={part(c.spent, c.limit!)}
              full={BigInt(c.left!) < 0n}
              onPress={() => open(c.id)}
            />
          ))}
          {data.unbudgeted !== '0' && (
            <Text look="small" style={{ marginTop: 8 }}>
              {t('budget.other', money(data.unbudgeted, currency))}
            </Text>
          )}
        </>
      ) : (
        <Empty>{t(now ? 'budget.none' : 'budget.nonePast')}</Empty>
      )}
      {now && (
        <Button
          kind={data.budget ? 'second' : 'main'}
          style={{ marginTop: 14 }}
          onPress={() => setEditing(true)}
        >
          {t(data.budget ? 'budget.edit' : 'budget.set')}
        </Button>
      )}
      <Ask topic="budget" />
      {editing && <BudgetSheet now={data} onClose={() => setEditing(false)} />}
    </>
  );
}

function Categories({ data }: { data: Spending }) {
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const open = useOpen(data.month);
  const list = data.categories.flatMap((c) => {
    const category = book.categories.find((x) => x.id === c.id);
    return category && !category.parentId && c.spent !== '0' ? [{ ...c, category }] : [];
  });
  if (!list.length) return <Empty>{t('spending.none')}</Empty>;
  return list.map((c) => (
    <BarRow
      key={c.id}
      title={nameOf(c.category)}
      end={money(c.spent, book.workspace.currency)}
      size={part(c.spent, list[0]!.spent)}
      onPress={() => open(c.id)}
    />
  ));
}

function Year({
  data,
  month,
  onPick,
  onOpen,
}: {
  data: Spending;
  month: string;
  onPick: (month: string) => void;
  onOpen: () => void;
}) {
  const { t, monthName } = useText();
  const { book } = useBook();
  const { year } = data;
  const one = year.months.find((m) => m.month === month);
  const figures = (total: { spending: string; income: string; saved: string }, saved: string) => (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(
        [
          [t('spending.spent'), total.spending],
          [t('spending.in'), total.income],
          [saved, total.saved],
        ] as const
      ).map(([label, amount]) => {
        const text = money(amount, book.workspace.currency);
        return (
          <View key={label} style={{ flex: 1 }}>
            <Text look="small">{label}</Text>
            <Text look="number" style={{ fontSize: text.length > 10 ? 15 : 19 }}>
              {text}
            </Text>
          </View>
        );
      })}
    </View>
  );
  return (
    <View style={{ gap: 18 }}>
      {figures(
        year,
        year.rate !== null && year.rate >= 0
          ? t('spending.savedPart', year.rate)
          : t('spending.saved'),
      )}
      <MonthsChart
        income
        months={year.months}
        selected={month}
        first={data.first}
        onPick={onPick}
      />
      {one && (
        <View style={{ gap: 8 }}>
          <Text look="heading">{monthName(month)}</Text>
          {figures(one, t('spending.saved'))}
          <Button kind="second" style={{ marginTop: 6 }} onPress={onOpen}>
            {t('spending.seeMonth', monthName(month))}
          </Button>
        </View>
      )}
    </View>
  );
}
