import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Page, Text } from '../ui/kit';
import { Empty, Records } from '../ui/records';

/** How am I doing this month? It fits on one screen; the rest is behind "See all". */
export default function Home() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const currency = book.workspace.currency;

  return (
    <Page>
      <Text look="quiet">{t('home.spent')}</Text>
      <Text look="title" role="none" style={{ fontSize: 52 }}>
        {money(book.month.spending, currency)}
      </Text>
      <Text look="quiet">{t('home.income', money(book.month.income, currency))}</Text>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 20,
        }}
      >
        <Text look="heading">{t('home.recent')}</Text>
        <Button kind="plain" onPress={() => router.navigate('/records')}>
          {t('home.all')}
        </Button>
      </View>
      {book.recent.length ? (
        <Records records={book.recent.slice(0, 5)} />
      ) : (
        <Empty>{t('home.empty')}</Empty>
      )}
    </Page>
  );
}
