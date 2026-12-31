import { addMonths } from '@mullu/core';
import type { Account } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useMonth } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Text } from './kit';
import { Empty, Records } from './records';

/** Records one month at a time, of every account or only one. */
export function Months({ account }: { account?: Account }) {
  const { t, language } = useText();
  const { book } = useBook();
  const current = book.today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const { data, error, refetch } = useMonth(month, account?.id);
  const move = (by: number) => setMonth(addMonths(`${month}-01`, by).slice(0, 7));
  const currency = account?.currency ?? book.workspace.currency;

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button
          kind="second"
          label={t('add.previousMonth')}
          disabled={!data || month <= data.first}
          onPress={() => move(-1)}
        >
          ‹
        </Button>
        <View style={{ alignItems: 'center' }}>
          <Text look="heading">
            {new Date(`${month}-01T12:00:00`).toLocaleDateString(language, {
              month: 'long',
              year: 'numeric',
            })}
          </Text>
          <Text look="small">
            {data
              ? `${t('records.spent', money(data.spending, currency))}, ${t('records.in', money(data.income, currency))}`
              : ' '}
          </Text>
        </View>
        <Button
          kind="second"
          label={t('add.nextMonth')}
          disabled={month >= current}
          onPress={() => move(1)}
        >
          ›
        </Button>
      </View>
      {data ? (
        data.records.length ? (
          <Records records={data.records} byDay />
        ) : (
          <Empty>{t('records.none')}</Empty>
        )
      ) : error ? (
        <View style={{ gap: 12, paddingVertical: 32 }}>
          <Text role="alert" style={{ textAlign: 'center' }}>
            {t('error.offlineRead')}
          </Text>
          <Button onPress={() => void refetch()}>{t('retry')}</Button>
        </View>
      ) : null}
    </>
  );
}
