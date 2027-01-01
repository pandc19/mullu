import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useMonth, useSpending } from '../../lib/book';
import { part } from '../../lib/chart';
import { money, useText } from '../../lib/text';
import { useLeft } from '../../ui/budgets';
import { Bar, BarRow, MonthsChart } from '../../ui/charts';
import { Heading, Page, Text } from '../../ui/kit';
import { LoadError, MonthBar } from '../../ui/month';
import { Records } from '../../ui/records';

/** One category: its months, its subcategories and its records. */
export default function CategorySpendingScreen() {
  const { id, month: from } = useLocalSearchParams<{ id: string; month?: string }>();
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const left = useLeft();
  const [month, setMonth] = useState(from ?? book.today.slice(0, 7));
  const { data, error, refetch } = useSpending(month, id);
  const records = useMonth(month, { category: id });
  const category = book.categories.find((c) => c.id === id);
  if (!category) return <Redirect href="/spending" />;

  const currency = book.workspace.currency;
  const income = category.type === 'income';
  const list = (income ? data?.sources : data?.categories) ?? [];
  const own = list.find((c) => c.id === id);
  const usual = data?.averages.categories.find((c) => c.id === id);
  const subs = list.flatMap((c) => {
    const sub = book.categories.find((x) => x.id === c.id);
    return sub?.parentId === id && c.spent !== '0' ? [{ name: nameOf(sub), spent: c.spent }] : [];
  });
  const rows =
    subs.length && own && own.direct !== '0'
      ? [...subs, { name: t('spending.direct'), spent: own.direct }]
      : subs;
  const largest = rows.reduce((max, r) => (BigInt(r.spent) > max ? BigInt(r.spent) : max), 0n);
  return (
    <Page>
      <Heading title={nameOf(category)} back="/spending" />
      <MonthBar
        month={month}
        first={data?.first}
        onMove={setMonth}
        detail={
          <Text look="small">
            {data
              ? `${t(income ? 'spending.received' : 'spending.spent')} ${money(own?.spent ?? '0', currency)}`
              : ' '}
          </Text>
        }
      />
      {data ? (
        <View style={{ gap: 16, marginTop: 14 }}>
          {own?.limit && (
            <View style={{ gap: 6 }}>
              <Text look="bold">{left(own.left!)}</Text>
              <Bar size={part(own.spent, own.limit)} full={BigInt(own.left!) < 0n} />
              <Text look="small">
                {t('budget.of', money(own.spent, currency), money(own.limit, currency))}
              </Text>
            </View>
          )}
          <View style={{ gap: 2 }}>
            <Text look="quiet">{t(income ? 'spending.receivedByMonth' : 'spending.byMonth')}</Text>
            <MonthsChart
              months={data.year.months}
              selected={month}
              first={data.first}
              height={90}
              onlyIncome={income}
              onPick={setMonth}
            />
            {usual && (
              <Text look="small">
                {t('average.in', month.slice(0, 4), money(usual.average, currency))}
              </Text>
            )}
          </View>
          {rows.length > 0 && (
            <View>
              {rows.map((r) => (
                <BarRow
                  key={r.name}
                  title={r.name}
                  end={money(r.spent, currency)}
                  size={part(r.spent, largest)}
                  income={income}
                />
              ))}
            </View>
          )}
          {records.data && records.data.records.length > 0 ? (
            <View>
              <Text look="heading">{t('spending.records')}</Text>
              <Records records={records.data.records} />
            </View>
          ) : (
            <Text look="small">
              {records.data ? t(income ? 'spending.noneIn' : 'spending.none') : ' '}
            </Text>
          )}
        </View>
      ) : error ? (
        <LoadError onRetry={() => void refetch()} />
      ) : null}
    </Page>
  );
}
