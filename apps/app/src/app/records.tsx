import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useBook, useSearch } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Field, Heading, Page, Text } from '../ui/kit';
import { LoadError, Months } from '../ui/month';
import { Empty, Records } from '../ui/records';

export default function AllRecords() {
  const { t } = useText();
  const router = useRouter();
  const { search } = useLocalSearchParams<{ search?: string }>();
  const [typed, setTyped] = useState('');
  const [text, setText] = useState('');
  useEffect(() => {
    // Waits for a pause, instead of asking for every letter.
    const timer = setTimeout(() => setText(typed.trim()), typed.trim() ? 250 : 0);
    return () => clearTimeout(timer);
  }, [typed]);
  return (
    <Page>
      <Heading title={t('records.title')} back="/home">
        <Button kind="plain" onPress={() => router.navigate('/trash')}>
          {t('home.trash')}
        </Button>
      </Heading>
      <View style={{ marginBottom: 16 }}>
        <Field
          label={t('search.label')}
          autoFocus={search === '1'}
          value={typed}
          onChangeText={setTyped}
          inputMode="search"
          placeholder={t('search.placeholder')}
          autoCorrect={false}
        />
      </View>
      {text && typed.trim() ? <Found text={text} /> : <Months />}
    </Page>
  );
}

function Found({ text }: { text: string }) {
  const { t } = useText();
  const { book } = useBook();
  const { data, error, refetch } = useSearch(text);
  const currency = book.workspace.currency;
  if (!data) return error ? <LoadError onRetry={() => void refetch()} /> : null;
  if (!data.count) return <Empty>{t('search.none')}</Empty>;
  return (
    <>
      <Text look="bold" role="status">
        {data.count === 1 ? t('search.found1') : t('search.found', data.count)}
      </Text>
      <Text look="small">
        {`${t('records.spent', money(data.spending, currency))}, ${t('records.in', money(data.income, currency))}`}
      </Text>
      <Records records={data.records} byDay />
      {data.count > data.records.length && (
        <Text look="small" style={{ marginTop: 16 }}>
          {t('search.more', data.records.length)}
        </Text>
      )}
    </>
  );
}
