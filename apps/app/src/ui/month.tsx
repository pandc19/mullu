import { addMonths } from '@mullu/core';
import type { Account } from '@mullu/schemas';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useHistory, useMonth } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Chip, Text, Wrap } from './kit';
import { Empty, Records } from './records';
import { useColors } from './theme';

/** Moves one month, or one year, at a time. Never before the first record, nor after today. */
export function MonthBar({
  month,
  first,
  byYear,
  detail,
  onMove,
}: {
  month: string;
  first: string | undefined;
  byYear?: boolean;
  detail?: ReactNode;
  onMove: (month: string) => void;
}) {
  const { t, monthName } = useText();
  const { book } = useBook();
  const current = book.today.slice(0, 7);
  const unit = (m: string) => (byYear ? m.slice(0, 4) : m);
  const move = (by: number) => {
    const next = addMonths(`${month}-01`, byYear ? by * 12 : by).slice(0, 7);
    onMove(next > current ? current : first && next < first ? first : next);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Button
        kind="second"
        label={t(byYear ? 'spending.previousYear' : 'add.previousMonth')}
        disabled={!first || unit(month) <= unit(first)}
        onPress={() => move(-1)}
      >
        ‹
      </Button>
      <View style={{ alignItems: 'center' }}>
        <Text look="heading">{byYear ? month.slice(0, 4) : monthName(month)}</Text>
        {detail}
      </View>
      <Button
        kind="second"
        label={t(byYear ? 'spending.nextYear' : 'add.nextMonth')}
        disabled={unit(month) >= unit(current)}
        onPress={() => move(1)}
      >
        ›
      </Button>
    </View>
  );
}

/** What to show when a month could not be read. */
export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useText();
  return (
    <View style={{ gap: 12, paddingVertical: 32 }}>
      <Text role="alert" style={{ textAlign: 'center' }}>
        {t('error.offlineRead')}
      </Text>
      <Button onPress={onRetry}>{t('retry')}</Button>
    </View>
  );
}

const ways = ['month', 'all'] as const;

/** Records of every account or only one: one month at a time, or all of them by month and day. */
export function Months({ account }: { account?: Account }) {
  const { t } = useText();
  const [way, setWay] = useState<(typeof ways)[number]>('month');
  return (
    <>
      <View style={{ marginBottom: 14 }}>
        <Wrap label={t('show')}>
          {ways.map((w) => (
            <Chip key={w} on={w === way} onPress={() => setWay(w)}>
              {t(`records.${w}`)}
            </Chip>
          ))}
        </Wrap>
      </View>
      {way === 'month' ? <OneMonth account={account} /> : <AllMonths account={account} />}
    </>
  );
}

type Of = { account: Account | undefined };
function useTotals(account: Account | undefined) {
  const { t } = useText();
  const { book } = useBook();
  const currency = account?.currency ?? book.workspace.currency;
  return ({ spending, income }: { spending: string; income: string }) =>
    `${t('records.spent', money(spending, currency))}, ${t('records.in', money(income, currency))}`;
}

function OneMonth({ account }: Of) {
  const { t } = useText();
  const { book } = useBook();
  const totals = useTotals(account);
  const [month, setMonth] = useState(book.today.slice(0, 7));
  const { data, error, refetch } = useMonth(month, account ? { account: account.id } : {});

  return (
    <>
      <MonthBar
        month={month}
        first={data?.first}
        onMove={setMonth}
        detail={<Text look="small">{data ? totals(data) : ' '}</Text>}
      />
      {data ? (
        data.records.length ? (
          <Records records={data.records} byDay />
        ) : (
          <Empty>{t('records.none')}</Empty>
        )
      ) : error ? (
        <LoadError onRetry={() => void refetch()} />
      ) : null}
    </>
  );
}

function AllMonths({ account }: Of) {
  const { t, monthName } = useText();
  const c = useColors();
  const totals = useTotals(account);
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useHistory(
    account?.id,
  );
  if (!data) return error ? <LoadError onRetry={() => void refetch()} /> : null;
  const months = data.pages.flatMap((page) => page.months);
  if (!months.length) return <Empty>{t('records.noneYet')}</Empty>;
  return (
    <View style={{ gap: 28 }}>
      {months.map((m) => (
        <View key={m.month}>
          <View style={{ borderBottomWidth: 2, borderColor: c.line, paddingBottom: 8 }}>
            <Text look="heading">{monthName(m.month)}</Text>
            <Text look="small">{totals(m)}</Text>
          </View>
          <Records records={m.records} byDay />
        </View>
      ))}
      {hasNextPage && (
        <Button kind="second" disabled={isFetchingNextPage} onPress={() => void fetchNextPage()}>
          {t('records.older')}
        </Button>
      )}
    </View>
  );
}
