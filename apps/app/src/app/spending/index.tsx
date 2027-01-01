import type { Spending } from '@mullu/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useSpending } from '../../lib/book';
import { monthToAverage, part } from '../../lib/chart';
import { money, useText } from '../../lib/text';
import { AsideList, PlanLines, SavedLines } from '../../ui/aside';
import { BudgetSheet, BudgetSummary, useLeft } from '../../ui/budgets';
import { BarRow, MonthsChart } from '../../ui/charts';
import { Ask } from '../../ui/guide';
import { Button, Chip, Heading, Page, Text, Wrap } from '../../ui/kit';
import { LoadError, MonthBar } from '../../ui/month';
import { Empty } from '../../ui/records';

const views = ['budgets', 'categories', 'year', 'average'] as const;
type View_ = (typeof views)[number];

/** One question at a time: what is left, where it went, how the year is going and what is normal. */
export default function SpendingScreen() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string; month?: string }>();
  const current = book.today.slice(0, 7);
  const [view, setView] = useState<View_>(
    views.find((v) => v === params.view) ?? (book.budget ? 'budgets' : 'categories'),
  );
  const [month, setMonth] = useState(params.month ?? current);
  const { data, error, refetch } = useSpending(month);
  // Back from a category finds the same view.
  const show = (next: View_) => {
    setView(next);
    router.setParams({ view: next });
  };
  return (
    <Page>
      <Heading title={t('spending.title')} back="/home" />
      <Wrap label={t('spending.title')}>
        {views.map((v) => (
          <Chip key={v} on={v === view} onPress={() => show(v)}>
            {t(`spending.${v}`)}
          </Chip>
        ))}
      </Wrap>
      <View style={{ height: 14 }} />
      {view === 'average' && data && <Average first={data.first} />}
      {view !== 'average' && (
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
      )}
      <View style={{ height: 10 }} />
      {data ? (
        view === 'average' ? null : view === 'budgets' ? (
          <Budgets data={data} />
        ) : view === 'categories' ? (
          <Categories data={data} />
        ) : (
          <Year data={data} onPick={setMonth} onOpen={() => show('categories')} month={month} />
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
  const any = data.budget !== null || data.aside !== null;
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
      ) : data.aside ? null : (
        <Empty>{t(now ? 'budget.none' : 'budget.nonePast')}</Empty>
      )}
      {data.aside && (
        <View style={{ marginTop: data.budget ? 18 : 0 }}>
          <AsideList aside={data.aside} now={now} />
        </View>
      )}
      {any && data.plan && (
        <View style={{ marginTop: 18 }}>
          <PlanLines plan={data.plan} />
        </View>
      )}
      {any && !now && (
        <View style={{ marginTop: 18 }}>
          <SavedLines saved={data.saved} />
        </View>
      )}
      {now && (
        <Button
          kind={any ? 'second' : 'main'}
          style={{ marginTop: 14 }}
          onPress={() => setEditing(true)}
        >
          {t(any ? 'budget.edit' : 'budget.set')}
        </Button>
      )}
      <Ask topic="budget" />
      <Ask topic="aside" />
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

/** What each category costs in a normal month of a year, to choose its budget. */
function Average({ first }: { first: string }) {
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const [month, setMonth] = useState(() => monthToAverage(book.today, first));
  const [editing, setEditing] = useState(false);
  const { data, error, refetch } = useSpending(month);
  const now = useSpending(book.today.slice(0, 7)).data;
  const open = useOpen(month);
  const currency = book.workspace.currency;
  const averages = data?.averages;
  const list = (averages?.categories ?? []).flatMap((c) => {
    const category = book.categories.find((x) => x.id === c.id);
    return category?.type === 'expense' && !category.parentId ? [{ ...c, category }] : [];
  });
  return (
    <>
      <MonthBar
        month={month}
        first={first}
        byYear
        onMove={setMonth}
        detail={
          averages && averages.months > 0 ? (
            <>
              <Text look="small">{t('average.spent', money(averages.spending, currency))}</Text>
              <Text look="small">{t('average.received', money(averages.income, currency))}</Text>
            </>
          ) : null
        }
      />
      <View style={{ height: 10 }} />
      {averages ? (
        <>
          {list.length ? (
            list.map((c) => (
              <BarRow
                key={c.id}
                title={nameOf(c.category)}
                end={t('average.each', money(c.average, currency))}
                detail={t('average.detail', money(c.total, currency), c.used, averages.months)}
                size={part(c.average, list[0]!.average)}
                onPress={() => open(c.id)}
              />
            ))
          ) : (
            <Empty>{t('average.none')}</Empty>
          )}
          {now && list.length > 0 && (
            <Button style={{ marginTop: 14 }} onPress={() => setEditing(true)}>
              {t(now.budget || now.aside ? 'budget.edit' : 'budget.set')}
            </Button>
          )}
          <Ask topic="average" />
          {editing && now && (
            <BudgetSheet now={now} averagesOf={month} onClose={() => setEditing(false)} />
          )}
        </>
      ) : error ? (
        <LoadError onRetry={() => void refetch()} />
      ) : null}
    </>
  );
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
          <SavedLines saved={data.saved} />
          <Button kind="second" style={{ marginTop: 6 }} onPress={onOpen}>
            {t('spending.seeMonth', monthName(month))}
          </Button>
        </View>
      )}
    </View>
  );
}
