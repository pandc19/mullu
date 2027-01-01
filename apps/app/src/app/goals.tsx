import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Goals, GoalSheet } from '../ui/goals';
import { Ask } from '../ui/guide';
import { Button, Heading, Page, Text } from '../ui/kit';
import { Empty } from '../ui/records';

/** What the user is saving for, by the account where the money is. */
export default function GoalsScreen() {
  const { t } = useText();
  const { book } = useBook();
  const [adding, setAdding] = useState(false);
  return (
    <Page>
      <Heading title={t('goals.title')} back="/accounts">
        <Button kind="plain" label={t('goals.new')} onPress={() => setAdding(true)}>
          + {t('add')}
        </Button>
      </Heading>
      {!book.goals.length && <Empty>{t('goals.none')}</Empty>}
      {book.accounts.map((a) => {
        const own = book.goals.filter((g) => g.accountId === a.id);
        return own.length ? (
          <View key={a.id} role="region" aria-label={a.name} style={{ marginBottom: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
              <Text look="heading" style={{ flex: 1 }}>
                {a.name}
              </Text>
              <Text look="quiet">{money(a.balance, a.currency)}</Text>
            </View>
            <Goals goals={own} />
          </View>
        ) : null;
      })}
      <Ask topic="goals" />
      {adding && <GoalSheet onClose={() => setAdding(false)} />}
    </Page>
  );
}
