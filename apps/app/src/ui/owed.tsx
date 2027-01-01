import { formatMinor, parseMinor } from '@mullu/core';
import type { Debtor } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { useDropOwed, usePayOwed } from '../lib/owed';
import { money, useText } from '../lib/text';
import { DateSheet } from './date-sheet';
import { Button, Field, Row, Sheet, Text } from './kit';
import { useReceiving } from './paid-back';
import { AccountSheet } from './pickers';

export const totalOwed = (people: Debtor[]) =>
  people.reduce((total, p) => total + BigInt(p.total), 0n);

/** On Home, only while somebody owes something. */
export function OwedRow() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  if (!book.owed.length) return null;
  return (
    <Row
      title={t('owed.title')}
      detail={book.owed.map((p) => p.name).join(', ')}
      end={<Text look="number">{money(totalOwed(book.owed), book.workspace.currency)}</Text>}
      onPress={() => router.navigate('/owed')}
    />
  );
}

/** All that one person owes, and what they pay of it. */
export function OwedSheet({ debtor, onClose }: { debtor: Debtor; onClose: () => void }) {
  const { t, day, category } = useText();
  const { book, saving } = useBook();
  const pay = usePayOwed();
  const drop = useDropOwed();
  const [text, setText] = useState(formatMinor(BigInt(debtor.total)).replaceAll(',', ''));
  const [date, setDate] = useState(book.today);
  const [accountId, setAccount] = useReceiving(null);
  const [step, setStep] = useState<'main' | 'date' | 'account'>('main');
  const currency = book.workspace.currency;
  const cents = parseMinor(text) ?? 0n;
  const rest = BigInt(debtor.total) - cents;
  const back = () => setStep('main');

  if (step === 'date')
    return (
      <DateSheet
        value={date}
        today={book.today}
        onPick={(picked) => {
          setDate(picked);
          back();
        }}
        onClose={back}
      />
    );
  if (step === 'account')
    return (
      <AccountSheet
        value={accountId}
        not={null}
        onPick={(picked) => {
          setAccount(picked);
          back();
        }}
        onClose={back}
      />
    );
  return (
    <Sheet
      title={debtor.name}
      detail={t('owed.owes', money(debtor.total, currency))}
      onClose={onClose}
    >
      <View style={{ gap: 4 }}>
        {debtor.shares.map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', gap: 12 }}>
            <Text look="small" style={{ flex: 1 }}>
              {`${s.expense.name || category(book.categories.find((c) => c.id === s.expense.categoryId))}, ${day(s.expense.date, book.today)}`}
            </Text>
            <Text look="small">{money(s.amount, currency)}</Text>
          </View>
        ))}
      </View>
      <Field
        label={t('back.amount')}
        value={text}
        onChangeText={setText}
        inputMode="decimal"
        selectTextOnFocus
      />
      {cents > 0n && rest !== 0n && (
        <Text look="small">
          {rest > 0n
            ? t('owed.rest', money(rest, currency))
            : t('owed.more', money(-rest, currency))}
        </Text>
      )}
      <View>
        <Row
          title={t('add.date')}
          end={<Text look="quiet">{day(date, book.today)}</Text>}
          onPress={() => setStep('date')}
        />
        <Row
          title={t('add.into')}
          end={<Text look="quiet">{book.accounts.find((a) => a.id === accountId)?.name}</Text>}
          onPress={() => setStep('account')}
        />
      </View>
      <Button
        disabled={saving || cents <= 0n || !accountId}
        onPress={() =>
          void pay(debtor.name, debtor.shares, cents, { accountId: accountId!, date }).then(
            (ok) => ok && onClose(),
          )
        }
      >
        {t('payers.confirm', money(cents, currency))}
      </Button>
      <Button
        kind="second"
        disabled={saving}
        onPress={() => void drop(debtor).then((ok) => ok && onClose())}
      >
        {t('owed.wont')}
      </Button>
      <Text look="small">{t('owed.wontHint')}</Text>
      <Button kind="second" onPress={onClose}>
        {t('close')}
      </Button>
    </Sheet>
  );
}
