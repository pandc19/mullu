import { cardDates, formatMinor, parseMinor } from '@mullu/core';
import type { Account, CardTerms } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { part } from '../lib/chart';
import { money, useText } from '../lib/text';
import { Bar } from './charts';
import { CardPlans } from './installments';
import { Button, Field, Row, Sheet, Text } from './kit';

/** "Pay by Jan 30", or that the day has passed. */
function usePayBy() {
  const { t, day } = useText();
  const { book } = useBook();
  return (due: string) => t(due < book.today ? 'card.late' : 'card.payBy', day(due, book.today));
}

/** Cards with something to pay, on Home. */
export function CardsToPay() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const payBy = usePayBy();
  return book.accounts
    .filter((a) => !a.deleted && a.card?.statement && a.card.statement.toPay !== '0')
    .map((a) => (
      <Row
        key={a.id}
        title={t('card.pay', a.name)}
        detail={payBy(a.card!.statement!.due)}
        end={<Text look="number">{money(a.card!.statement!.toPay, a.currency)}</Text>}
        onPress={() => router.navigate(`/accounts/${a.id}`)}
      />
    ));
}

/** What can still be used, what to pay and by when. */
export function CardSummary({ account }: { account: Account }) {
  const { t, day } = useText();
  const { book } = useBook();
  const router = useRouter();
  const payBy = usePayBy();
  const [editing, setEditing] = useState(false);
  const { card, currency } = account;
  const statement = card?.statement;
  const toPay = BigInt(statement?.toPay ?? 0);
  return (
    <View role="region" aria-label={t('card.title')} style={{ gap: 12, marginBottom: 20 }}>
      {card?.limit && card.available && (
        <View style={{ gap: 6 }}>
          <Text look="bold">
            {card.available.startsWith('-')
              ? t('card.over', money(-BigInt(card.available), currency))
              : t('card.available', money(card.available, currency))}
          </Text>
          <Bar
            size={part(BigInt(card.limit) - BigInt(card.available), card.limit)}
            full={card.available.startsWith('-')}
          />
          <Text look="small">{t('card.ofLimit', money(card.limit, currency))}</Text>
        </View>
      )}
      {statement && (
        <View style={{ gap: 4 }}>
          <Text look="bold">
            {toPay ? `${payBy(statement.due)}: ${money(toPay, currency)}` : t('card.nothing')}
          </Text>
          <Text look="small">
            {t('card.dates', day(statement.cut, book.today), day(statement.next, book.today))}
          </Text>
        </View>
      )}
      {toPay > 0n && (
        <Button
          onPress={() =>
            router.navigate({
              pathname: '/',
              params: { to: account.id, amount: formatMinor(toPay).replaceAll(',', '') },
            })
          }
        >
          {t('card.record')}
        </Button>
      )}
      <View style={{ alignItems: 'flex-start' }}>
        <Button kind="plain" onPress={() => setEditing(true)}>
          {t(card ? 'card.change' : 'card.add')}
        </Button>
      </View>
      <CardPlans account={account} />
      {editing && <TermsSheet account={account} onClose={() => setEditing(false)} />}
    </View>
  );
}

const readDay = (text: string) => {
  const typed = text.trim();
  if (!typed) return null;
  return /^\d{1,2}$/.test(typed) && Number(typed) >= 1 && Number(typed) <= 31
    ? Number(typed)
    : undefined;
};

function TermsSheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t, day } = useText();
  const { book, change, saving } = useBook();
  const { card } = account;
  const [limitText, setLimit] = useState(
    card?.limit ? formatMinor(BigInt(card.limit)).replaceAll(',', '') : '',
  );
  const [cutText, setCut] = useState(String(card?.statementDay ?? ''));
  const [dueText, setDue] = useState(String(card?.dueDay ?? ''));
  const limit = limitText.trim() ? parseMinor(limitText) : null;
  const [statementDay, dueDay] = [readDay(cutText), readDay(dueText)];
  // The two days only mean something together.
  const ready =
    limit !== undefined &&
    limit !== 0n &&
    statementDay !== undefined &&
    dueDay !== undefined &&
    (statementDay === null) === (dueDay === null);
  const dates = statementDay && dueDay ? cardDates(book.today, statementDay, dueDay) : null;
  const save = async () => {
    if (!ready) return;
    const body: CardTerms = { limit: limit === null ? null : String(limit), statementDay, dueDay };
    const done = { message: t('category.saved') };
    if (await change('PUT', `/accounts/${account.id}/card`, body, done)) onClose();
  };
  const dayField = (label: string, value: string, onChangeText: (text: string) => void) => (
    <Field
      label={label}
      value={value}
      onChangeText={onChangeText}
      inputMode="numeric"
      maxLength={2}
      placeholder="1 - 31"
      selectTextOnFocus
      containerStyle={{ flex: 1 }}
    />
  );
  return (
    <Sheet title={t('card.title')} detail={account.name} onClose={onClose}>
      <Field
        label={t('card.limit')}
        value={limitText}
        onChangeText={setLimit}
        inputMode="decimal"
        placeholder="0.00"
        selectTextOnFocus
      />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
        {dayField(t('card.cutDay'), cutText, setCut)}
        {dayField(t('card.dueDay'), dueText, setDue)}
      </View>
      <Text look="small">
        {dates
          ? t('card.example', day(dates.cut, book.today), day(dates.due, book.today))
          : t('card.daysHint')}
      </Text>
      <Button disabled={saving || !ready} onPress={() => void save()}>
        {t('save')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
