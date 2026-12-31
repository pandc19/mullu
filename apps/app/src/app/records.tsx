import { addMonths } from '@mullu/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useMonth } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Heading, Page, Text } from '../ui/kit';
import { Empty, Records } from '../ui/records';

/** Every record, one month at a time. */
export default function AllRecords() {
  const { t, language } = useText();
  const { book } = useBook();
  const router = useRouter();
  const current = book.today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const { data, error, refetch } = useMonth(month);
  const move = (by: number) => setMonth(addMonths(`${month}-01`, by).slice(0, 7));
  const currency = book.workspace.currency;

  return (
    <Page>
      <Heading title={t('records.title')} back="/home">
        <Button kind="plain" onPress={() => router.navigate('/trash')}>
          {t('home.trash')}
        </Button>
      </Heading>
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
    </Page>
  );
}
