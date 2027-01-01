import type { RuleSummary } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useBook } from '../../lib/book';
import type { Brand } from '../../lib/brands';
import { brands } from '../../lib/brands';
import { useText } from '../../lib/text';
import { BrandTile, RecordBadge } from '../../ui/badge';
import { Ask } from '../../ui/guide';
import { Button, Heading, Page, Row, Sheet, Text } from '../../ui/kit';
import { PaymentAmount } from '../../ui/payment';
import { Empty } from '../../ui/records';

export default function Recurring() {
  const { t, day } = useText();
  const { book } = useBook();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [showStopped, setShowStopped] = useState(false);
  const active = book.rules.filter((r) => !r.stopped);
  const stopped = book.rules.filter((r) => r.stopped);
  const account = (id: string | null | undefined) => book.accounts.find((a) => a.id === id);

  const row = (r: RuleSummary) => (
    <Row
      key={r.id}
      title={r.name}
      detail={
        r.next
          ? `${t(`repeat.${r.repeat}`)}. ${t(
              r.next.date <= book.today ? 'rules.lateSince' : 'rules.nextOn',
              day(r.next.date, book.today),
            )}`
          : t('rules.stopped')
      }
      start={
        <RecordBadge
          name={r.name}
          from={account(r.next?.accountId)}
          to={account(r.next?.toAccountId)}
        />
      }
      end={r.next && <PaymentAmount payment={r.next} />}
      onPress={() => router.navigate(`/recurring/${r.id}`)}
    />
  );
  return (
    <Page>
      <Heading title={t('rules.title')} back="/settings">
        <Button kind="plain" label={t('rules.new')} onPress={() => setAdding(true)}>
          + {t('add')}
        </Button>
      </Heading>
      {active.map(row)}
      {!active.length && <Empty>{t('rules.none')}</Empty>}
      {stopped.length > 0 &&
        (showStopped ? (
          stopped.map(row)
        ) : (
          <Button kind="plain" style={{ marginTop: 12 }} onPress={() => setShowStopped(true)}>
            {t('rules.showStopped', stopped.length)}
          </Button>
        ))}
      <Ask topic="recurring" />
      {adding && <NewRuleSheet onClose={() => setAdding(false)} />}
    </Page>
  );
}

/** Common services in one tap. Anything else starts from the amount, like any record. */
function NewRuleSheet({ onClose }: { onClose: () => void }) {
  const { t } = useText();
  const router = useRouter();
  const start = (brand?: Brand) => {
    onClose();
    router.navigate({
      pathname: '/',
      params: {
        repeat: 'month:1',
        ...(brand ? { name: brand.name, category: brand.category } : {}),
      },
    });
  };
  return (
    <Sheet title={t('rules.what')} onClose={onClose}>
      <Button onPress={() => start()}>{t('rules.somethingElse')}</Button>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, paddingVertical: 4 }}>
        {brands.map((brand) => (
          <Pressable
            key={brand.name}
            role="button"
            onPress={() => start(brand)}
            style={{ width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2 }}
          >
            <BrandTile brand={brand} size={48} />
            <Text look="small" style={{ fontSize: 13, textAlign: 'center' }}>
              {brand.name}
            </Text>
          </Pressable>
        ))}
      </View>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
