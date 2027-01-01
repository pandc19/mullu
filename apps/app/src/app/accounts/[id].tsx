import type { Account } from '@mullu/schemas';
import { isDebt } from '@mullu/schemas';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../../lib/book';
import { money, useText } from '../../lib/text';
import { CorrectBalanceSheet, EditAccountSheet } from '../../ui/accounts';
import { Badge, lookOf } from '../../ui/badge';
import { CardSummary } from '../../ui/cards';
import { Goals } from '../../ui/goals';
import { Button, Heading, Page, Text } from '../../ui/kit';
import { Months } from '../../ui/month';
import { useColors } from '../../ui/theme';

/** What was put in an investment, and what it earned or lost since. */
function Gain({ account, gain }: { account: Account; gain: bigint }) {
  const { t } = useText();
  const c = useColors();
  const invested = BigInt(account.balance) - gain;
  return (
    <>
      {/* Below zero when more was taken out than put in: only the gain says something then. */}
      {invested > 0n && (
        <Text look="small">{t('accounts.invested', money(invested, account.currency))}</Text>
      )}
      {gain !== 0n && (
        <Text look="bold" style={{ color: gain > 0n ? c.income : c.action }}>
          {gain > 0n
            ? t('accounts.profit', money(gain, account.currency))
            : t('accounts.loss', money(-gain, account.currency))}
        </Text>
      )}
    </>
  );
}

/** One account: what it holds, and its records. */
export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useText();
  const { book } = useBook();
  const [editing, setEditing] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const account = book.accounts.find((a) => a.id === id);
  if (!account || account.deleted) return <Redirect href="/accounts" />;

  const goals = book.goals.filter((g) => g.accountId === account.id);
  const owes = isDebt(account.kind) && BigInt(account.balance) < 0n;
  return (
    <Page>
      <Heading title={account.name} back="/accounts">
        <Button kind="plain" onPress={() => setEditing(true)}>
          {t('edit')}
        </Button>
      </Heading>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 }}>
        <Badge look={lookOf(account)} size={56} />
        <View>
          <Text look="quiet">{owes ? t('accounts.oweLabel') : t(`kind.${account.kind}`)}</Text>
          <Text look="title" role="none">
            {money(owes ? -BigInt(account.balance) : account.balance, account.currency)}
          </Text>
          {account.gain !== null && <Gain account={account} gain={BigInt(account.gain)} />}
        </View>
      </View>
      <View style={{ marginBottom: 20 }}>
        <Button kind="second" onPress={() => setCorrecting(true)}>
          {t('accounts.correct')}
        </Button>
      </View>
      {account.kind === 'card' && <CardSummary account={account} />}
      {goals.length > 0 && (
        <View role="region" aria-label={t('goals.title')} style={{ marginBottom: 20 }}>
          <Text look="heading">{t('goals.title')}</Text>
          <Goals goals={goals} />
        </View>
      )}
      <Months key={account.id} account={account} />
      {correcting && <CorrectBalanceSheet account={account} onClose={() => setCorrecting(false)} />}
      {editing && <EditAccountSheet account={account} onClose={() => setEditing(false)} />}
    </Page>
  );
}
