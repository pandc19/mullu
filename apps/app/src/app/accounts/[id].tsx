import { isDebt } from '@mullu/schemas';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../../lib/book';
import { money, useText } from '../../lib/text';
import { EditAccountSheet } from '../../ui/accounts';
import { Badge, lookOf } from '../../ui/badge';
import { Button, Heading, Page, Text } from '../../ui/kit';
import { Months } from '../../ui/month';

/** One account: what it holds, and its records. */
export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useText();
  const { book } = useBook();
  const [editing, setEditing] = useState(false);
  const account = book.accounts.find((a) => a.id === id);
  if (!account) return <Redirect href="/accounts" />;

  const owes = isDebt(account.kind) && BigInt(account.balance) < 0n;
  return (
    <Page>
      <Heading title={account.name} back="/accounts">
        <Button kind="plain" onPress={() => setEditing(true)}>
          {t('edit')}
        </Button>
      </Heading>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 20 }}>
        <Badge look={lookOf(account)} size={56} />
        <View>
          <Text look="quiet">{owes ? t('accounts.oweLabel') : t(`kind.${account.kind}`)}</Text>
          <Text look="title" role="none">
            {money(owes ? -BigInt(account.balance) : account.balance, account.currency)}
          </Text>
        </View>
      </View>
      <Months key={account.id} account={account} />
      {editing && <EditAccountSheet account={account} onClose={() => setEditing(false)} />}
    </Page>
  );
}
