import { addMonths } from '@mullu/core';
import type { Account } from '@mullu/schemas';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useMonth } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Text } from './kit';
import { Empty, Records } from './records';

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

/** Records one month at a time, of every account or only one. */
export function Months({ account }: { account?: Account }) {
  const { t } = useText();
  const { book } = useBook();
  const [month, setMonth] = useState(book.today.slice(0, 7));
  const { data, error, refetch } = useMonth(month, account ? { account: account.id } : {});
  const currency = account?.currency ?? book.workspace.currency;

  return (
    <>
      <MonthBar
        month={month}
        first={data?.first}
        onMove={setMonth}
        detail={
          <Text look="small">
            {data
              ? `${t('records.spent', money(data.spending, currency))}, ${t('records.in', money(data.income, currency))}`
              : ' '}
          </Text>
        }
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
