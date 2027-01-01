import { formatMinor, newId, parseMinor } from '@mullu/core';
import type { NewRecord, PaidBack, Share } from '@mullu/schemas';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useBook, useSearch } from '../lib/book';
import { usePayOwed } from '../lib/owed';
import { money, useText } from '../lib/text';
import { Button, Chip, Field, Row, Sheet, Text, Wrap } from './kit';
import { AccountSheet, CategoryChips } from './pickers';

/** An expense, as little as needed to choose it or pay for it. */
export interface Expense {
  id: string;
  name: string;
  categoryId: string | null;
}

/** What somebody paid for: one expense or, without an ID, a whole category. */
export type PaidFor = Omit<Expense, 'id'> & { id: string | null };

/** "Paid back $8.00, $4.00 is yours". Nothing when nobody paid. */
export function usePaidBack() {
  const { t } = useText();
  const { book } = useBook();
  const { currency } = book.workspace;
  return (total: string, paid: PaidBack | null) =>
    paid
      ? t(
          'back.yours',
          money(paid.total, currency),
          money(BigInt(total) - BigInt(paid.total), currency),
        )
      : '';
}

/** Where money from others goes. Nobody pays into a credit card: the usual account, or the first that holds money. */
export function useReceiving(paidFrom: string | null) {
  const { book } = useBook();
  const holds = book.accounts.filter((a) => !a.hidden && a.kind !== 'card' && a.kind !== 'loan');
  return useState(
    (holds.find((a) => a.isDefault) ?? holds.find((a) => a.id === paidFrom) ?? holds[0])?.id ??
      paidFrom,
  );
}

/** The line that opens it from an expense. */
export function PaidBackRow({
  total,
  paid,
  onPress,
}: {
  total: string;
  paid: PaidBack | null;
  onPress: () => void;
}) {
  const { t } = useText();
  const words = usePaidBack();
  return (
    <Row
      title={t('back.action')}
      detail={words(total, paid)}
      end={<Text look="quiet">{t('add')}</Text>}
      onPress={onPress}
    />
  );
}

/** Somebody paid the user for an expense, all of it or their part. */
export function PaidBackSheet({
  expense,
  total,
  paid,
  owed,
  accountId: paidFrom,
  onClose,
  onDone,
}: {
  expense: Expense & { categoryId: string };
  total: string;
  paid: PaidBack | null;
  /** Who still has to pay their part. */
  owed: Share[];
  accountId: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, category } = useText();
  const { book, change, saving } = useBook();
  const words = usePaidBack();
  const { currency } = book.workspace;
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [accountId, setAccount] = useReceiving(paidFrom);
  const pay = usePayOwed();
  // Somebody who was expected to pay. Chosen by tapping, or by typing their name.
  const who = owed.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
  const [picking, setPicking] = useState(false);
  // Kept until it is saved, so trying again after a lost answer can't save it twice.
  const id = useRef(newId());
  const cents = parseMinor(amount) ?? 0n;
  const save = async () => {
    if (cents <= 0n || !accountId) return;
    if (who) {
      if (await pay(who.name, [who], cents, { accountId })) onDone();
      return;
    }
    const body: NewRecord = {
      id: id.current,
      type: 'income',
      amount: String(cents),
      date: book.today,
      name: name.trim(),
      accountId,
      categoryId: expense.categoryId,
      paysBack: expense.id,
    };
    const undo = () =>
      void change('POST', `/records/${body.id}/delete`, undefined, { message: t('home.deleted') });
    if (await change('POST', '/records', body, { message: t('payment.recorded'), undo })) onDone();
  };
  if (picking) {
    return (
      <AccountSheet
        value={accountId}
        not={null}
        onPick={(picked) => {
          setAccount(picked);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    );
  }
  const inCategory = category(book.categories.find((c) => c.id === expense.categoryId));
  return (
    <Sheet
      title={t('back.action')}
      detail={`${expense.name || inCategory}, ${money(total, currency)}`}
      onClose={onClose}
    >
      {paid && (
        <View>
          <Text look="bold">{words(total, paid)}</Text>
          {paid.from.map((p, i) => (
            <Text key={i} look="small">
              {[p.name, money(p.amount, currency)].filter(Boolean).join(' ')}
            </Text>
          ))}
        </View>
      )}
      {owed.length > 0 && (
        <Wrap label={t('owed.title')}>
          {owed.map((s) => (
            <Chip
              key={s.id}
              on={who?.id === s.id}
              onPress={() => {
                setName(s.name);
                setAmount(formatMinor(BigInt(s.amount)).replaceAll(',', ''));
              }}
            >
              {`${s.name} ${money(s.amount, currency)}`}
            </Chip>
          ))}
        </Wrap>
      )}
      <Field
        label={t('back.amount')}
        value={amount}
        onChangeText={setAmount}
        inputMode="decimal"
        placeholder="0.00"
        autoFocus
      />
      <Field
        label={t('add.who')}
        value={name}
        onChangeText={setName}
        onSubmitEditing={() => void save()}
      />
      <Row
        title={t('add.into')}
        end={<Text look="quiet">{book.accounts.find((a) => a.id === accountId)?.name}</Text>}
        onPress={() => setPicking(true)}
      />
      <Text look="small">{t('back.hint', inCategory)}</Text>
      <Button disabled={saving || cents <= 0n || !accountId} onPress={() => void save()}>
        {cents > 0n ? t('add.save', money(cents, currency)) : t('save')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('back')}
      </Button>
    </Sheet>
  );
}

/** What somebody is paying for: an expense, recent or found by searching, or a category. */
export function PaidForSheet({
  value,
  onPick,
  onClose,
}: {
  value: PaidFor | null;
  /** Null: for nothing in particular, so it is income. */
  onPick: (picked: PaidFor | null) => void;
  onClose: () => void;
}) {
  const { t, day, category, recordName } = useText();
  const { book } = useBook();
  const [way, setWay] = useState<'expense' | 'category'>(
    value && !value.id ? 'category' : 'expense',
  );
  const [categoryId, setCategory] = useState(value && !value.id ? value.categoryId : null);
  const [typed, setTyped] = useState('');
  const [text, setText] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setText(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const { data } = useSearch(text);
  const list = (typed.trim() && text ? (data?.records ?? []) : book.recent)
    .filter((r) => r.type === 'expense' && BigInt(r.amount) > 0n && r.categoryId)
    .slice(0, typed.trim() ? 30 : 8);
  return (
    <Sheet title={t('back.which')} onClose={onClose}>
      <Wrap label={t('back.which')}>
        {(['expense', 'category'] as const).map((w) => (
          <Chip key={w} on={w === way} onPress={() => setWay(w)}>
            {t(`back.${w}`)}
          </Chip>
        ))}
      </Wrap>
      {way === 'category' ? (
        <>
          <Text look="small">{t('back.categoryHint')}</Text>
          <CategoryChips type="expense" value={categoryId} onPick={setCategory} />
          <Button disabled={!categoryId} onPress={() => onPick({ id: null, name: '', categoryId })}>
            {t('done')}
          </Button>
        </>
      ) : (
        <>
          <Field
            label={t('search.label')}
            value={typed}
            onChangeText={setTyped}
            inputMode="search"
            placeholder={t('search.placeholder')}
            autoCorrect={false}
          />
          <View>
            {list.map((r) => (
              <Row
                key={r.id}
                title={recordName(r, book)}
                detail={[
                  r.name && category(book.categories.find((c) => c.id === r.categoryId)),
                  day(r.date, book.today),
                ]
                  .filter(Boolean)
                  .join(', ')}
                end={<Text look="number">{money(r.total, book.workspace.currency)}</Text>}
                onPress={() => onPick(r)}
              />
            ))}
            {!list.length && <Text look="small">{t('search.none')}</Text>}
          </View>
        </>
      )}
      {value && (
        <Button kind="second" onPress={() => onPick(null)}>
          {t('back.notOne')}
        </Button>
      )}
      <Button kind="second" onPress={onClose}>
        {t('back')}
      </Button>
    </Sheet>
  );
}
