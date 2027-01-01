import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { ApiError } from '../lib/api';
import { useBook, useBookQuery } from '../lib/book';
import { money, useText } from '../lib/text';
import { AsideRow } from '../ui/aside';
import { BudgetSummary } from '../ui/budgets';
import { CardsToPay } from '../ui/cards';
import { CategoryCards } from '../ui/category-cards';
import { Button, Page, Row, SearchButton, Text } from '../ui/kit';
import { OwedRow, totalOwed } from '../ui/owed';
import { Upcoming } from '../ui/payment';
import { Empty, Records } from '../ui/records';
import { UnsentRecords } from '../ui/unsent';
import { UntilPaidRow } from '../ui/until-paid';

const line = {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
} as const;

/** How am I doing this month, and what is coming? It fits on one screen; the rest is behind "See all". */
export default function Home() {
  const { t, day } = useText();
  const { book } = useBook();
  const { data: seen, error } = useBookQuery();
  const offline = error instanceof ApiError && error.code === 'offline';
  const router = useRouter();
  const currency = book.workspace.currency;
  const waiting = book.payers.filter((p) => p.waiting.length);
  const expected = waiting.reduce(
    (sum, p) => sum + BigInt(p.amount) * BigInt(p.waiting.length),
    0n,
  );

  return (
    <Page>
      {offline && seen && (
        <Text look="small" style={{ marginBottom: 12 }}>
          {t('unsent.offline', day(seen.today, book.today))}
        </Text>
      )}
      <UnsentRecords />
      <View style={line}>
        <Text look="quiet">{t('home.spent')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <Button kind="plain" onPress={() => router.navigate('/spending')}>
            {t('spending.open')}
          </Button>
          <SearchButton onPress={() => router.navigate('/records?search=1')} />
        </View>
      </View>
      <Text look="title" role="none" style={{ fontSize: 52 }}>
        {money(book.month.spending, currency)}
      </Text>
      <Text look="quiet">{t('home.income', money(book.month.income, currency))}</Text>
      {book.budget && (
        <View style={{ marginTop: 10 }}>
          <BudgetSummary budget={book.budget} />
        </View>
      )}

      <CategoryCards />

      <View style={[line, { marginTop: 14 }]}>
        <Text look="heading">
          {book.upcomingTotal !== '0'
            ? t('rules.toPay', money(book.upcomingTotal, currency))
            : t('rules.comingUp')}
        </Text>
        <Button kind="plain" label={t('rules.title')} onPress={() => router.navigate('/recurring')}>
          {t(book.rules.length ? 'home.all' : 'add')}
        </Button>
      </View>
      {book.upcoming.length ? (
        <Upcoming payments={book.upcoming.slice(0, 3)} />
      ) : (
        <Text look="small">{t(book.rules.length ? 'rules.nothingSoon' : 'rules.none')}</Text>
      )}

      <CardsToPay />
      <AsideRow />
      {book.untilPaid && (
        <UntilPaidRow until={book.untilPaid} waiting={expected + totalOwed(book.owed)} />
      )}

      <OwedRow />
      {waiting.length > 0 && (
        <Row
          title={t('payers.waiting')}
          detail={waiting.map((p) => p.name).join(', ')}
          end={<Text look="number">{money(expected, currency)}</Text>}
          onPress={() => router.navigate('/payers')}
        />
      )}

      <View role="region" aria-label={t('home.recent')}>
        <View style={[line, { marginTop: 14 }]}>
          <Text look="heading">{t('home.recent')}</Text>
          <Button kind="plain" onPress={() => router.navigate('/records')}>
            {t('home.all')}
          </Button>
        </View>
        {book.recent.length ? (
          <Records records={book.recent.slice(0, 4)} />
        ) : (
          <Empty>{t('home.empty')}</Empty>
        )}
      </View>
    </Page>
  );
}
