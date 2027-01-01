import { addMonths, formatMinor, newId, parseMinor } from '@mullu/core';
import type { NewPayer, NewRecord, Payer, PayerChange } from '@mullu/schemas';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { DateSheet } from './date-sheet';
import { Button, Chip, Field, Row, Sheet, Text, Wrap } from './kit';
import { AccountSheet, CategorySheet } from './pickers';

const plain = (cents: string) => formatMinor(BigInt(cents)).replaceAll(',', '');

/** The account to use when none was chosen, or when the chosen one is hidden now. */
function useAccount(saved?: string) {
  const { book } = useBook();
  const shown = book.accounts.filter((a) => !a.hidden);
  const [picked, pick] = useState(saved);
  const account =
    shown.find((a) => a.id === picked) ?? shown.find((a) => a.isDefault) ?? shown.at(0);
  return [account, pick] as const;
}

/** Records what somebody paid, with Undo. Without details, it is the usual amount today. */
export function usePaid() {
  const { t, monthName } = useText();
  const { book, change } = useBook();
  return (
    payer: Payer,
    month: string,
    { id = newId(), ...details }: Partial<Pick<NewRecord, 'id' | 'amount' | 'date' | 'accountId'>>,
  ) => {
    const body: NewRecord = {
      type: 'income',
      id,
      amount: payer.amount,
      date: book.today,
      accountId: payer.accountId,
      ...details,
      name: payer.name,
      categoryId: payer.categoryId,
      payer: { id: payer.id, month },
    };
    return change('POST', '/records', body, {
      message: t('payers.recorded', payer.name, monthName(month)),
      undo: () =>
        void change('POST', `/records/${id}/delete`, undefined, { message: t('home.deleted') }),
    });
  };
}

/** Confirms one month: how much came in, when and where. */
export function PaidSheet({
  payer,
  month: first,
  onClose,
}: {
  payer: Payer;
  month: string;
  onClose: () => void;
}) {
  const { t, day, monthName } = useText();
  const { book, change, saving } = useBook();
  const paid = usePaid();
  const id = useRef(newId());
  const [month, setMonth] = useState(first);
  const [text, setText] = useState(plain(payer.amount));
  const [date, setDate] = useState(book.today);
  const [account, setAccount] = useAccount(payer.accountId);
  const [step, setStep] = useState<'main' | 'date' | 'account'>('main');
  const cents = parseMinor(text);
  const months = [...payer.waiting, ...(payer.next ? [payer.next] : [])];
  const back = () => setStep('main');

  const save = async () => {
    if (!cents || cents <= 0n || !account) return;
    const details = { id: id.current, amount: String(cents), date, accountId: account.id };
    if (await paid(payer, month, details)) onClose();
  };
  const skip = async () => {
    const path = `/payers/${payer.id}`;
    const done = {
      message: t('payers.skippedNow', payer.name, monthName(month)),
      undo: () => void change('PATCH', path, { ask: month } satisfies PayerChange),
    };
    if (await change('PATCH', path, { skip: month } satisfies PayerChange, done)) onClose();
  };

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
        value={account?.id ?? null}
        not={null}
        onPick={(picked) => {
          setAccount(picked);
          back();
        }}
        onClose={back}
      />
    );
  return (
    <Sheet title={payer.name} detail={months.length > 1 ? '' : monthName(month)} onClose={onClose}>
      {months.length > 1 && (
        <View style={{ gap: 6 }}>
          <Text look="small">{t('payers.month')}</Text>
          <Wrap label={t('payers.month')}>
            {months.map((m) => (
              <Chip key={m} on={m === month} onPress={() => setMonth(m)}>
                {monthName(m)}
              </Chip>
            ))}
          </Wrap>
        </View>
      )}
      <Field
        label={t('back.amount')}
        value={text}
        onChangeText={setText}
        inputMode="decimal"
        selectTextOnFocus
      />
      <View>
        <Row
          title={t('add.date')}
          end={<Text look="quiet">{day(date, book.today)}</Text>}
          onPress={() => setStep('date')}
        />
        <Row
          title={t('add.into')}
          end={<Text look="quiet">{account?.name}</Text>}
          onPress={() => setStep('account')}
        />
      </View>
      <Button disabled={saving || !cents || cents <= 0n} onPress={() => void save()}>
        {t('payers.confirm', money(cents && cents > 0n ? cents : 0n, book.workspace.currency))}
      </Button>
      <Button kind="second" disabled={saving} onPress={() => void skip()}>
        {t('payers.skip', monthName(month))}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('close')}
      </Button>
    </Sheet>
  );
}

/** Somebody who pays every month: who, how much and for what. */
export function PayerSheet({
  payer,
  onPaid,
  onClose,
}: {
  /** Nobody: a new one. */
  payer?: Payer;
  /** Opens the payment of a month. */
  onPaid?: (month: string) => void;
  onClose: () => void;
}) {
  const { t, monthName, category: nameOf } = useText();
  const { book, change, saving } = useBook();
  const [id] = useState(newId);
  const now = book.today.slice(0, 7);
  const starts = [now, addMonths(`${now}-01`, 1).slice(0, 7)];
  const usual = book.categories.find((c) => c.starterKey === 'subscriptions' && !c.hidden);
  const [name, setName] = useState(payer?.name ?? '');
  const [text, setText] = useState(payer ? plain(payer.amount) : '');
  const [since, setSince] = useState(now);
  const [categoryId, setCategory] = useState(payer?.categoryId ?? usual?.id ?? null);
  const [account, setAccount] = useAccount(payer?.accountId);
  const [step, setStep] = useState<'main' | 'category' | 'account'>('main');
  const cents = parseMinor(text);
  const back = () => setStep('main');

  const save = async () => {
    if (!name.trim() || !cents || cents <= 0n || !categoryId || !account) return;
    const body = {
      name: name.trim(),
      amount: String(cents),
      categoryId,
      accountId: account.id,
    };
    const saved = payer
      ? await change('PATCH', `/payers/${payer.id}`, body satisfies PayerChange, {
          message: t('category.saved'),
        })
      : await change('POST', '/payers', { ...body, id, since } satisfies NewPayer, {
          message: t('payers.added', body.name),
        });
    if (saved) onClose();
  };
  const remove = async () => {
    const path = `/payers/${payer!.id}`;
    const done = {
      message: t('payers.removed', payer!.name),
      undo: () => void change('PATCH', path, { removed: false } satisfies PayerChange),
    };
    if (await change('PATCH', path, { removed: true } satisfies PayerChange, done)) onClose();
  };

  if (step === 'category')
    return <CategorySheet type="expense" value={categoryId} onPick={setCategory} onClose={back} />;
  if (step === 'account')
    return (
      <AccountSheet
        value={account?.id ?? null}
        not={null}
        onPick={(picked) => {
          setAccount(picked);
          back();
        }}
        onClose={back}
      />
    );
  const month = payer && (payer.waiting[0] ?? payer.next);
  return (
    <Sheet title={payer?.name ?? t('payers.new')} onClose={onClose}>
      <Field label={t('payers.who')} autoFocus={!payer} value={name} onChangeText={setName} />
      <Field
        label={t('payers.amount')}
        value={text}
        onChangeText={setText}
        inputMode="decimal"
        placeholder="0.00"
        selectTextOnFocus
      />
      <View>
        <Row
          title={t('back.which')}
          end={
            <Text look="quiet">
              {nameOf(book.categories.find((c) => c.id === categoryId)) || t('back.choose')}
            </Text>
          }
          onPress={() => setStep('category')}
        />
        <Row
          title={t('add.into')}
          end={<Text look="quiet">{account?.name}</Text>}
          onPress={() => setStep('account')}
        />
        {payer?.skipped.slice(-3).map((m) => (
          <Row
            key={m}
            title={monthName(m)}
            detail={t('payers.skipped')}
            end={
              <Button
                kind="plain"
                label={t('payers.askFor', monthName(m))}
                disabled={saving}
                onPress={() =>
                  void change('PATCH', `/payers/${payer.id}`, { ask: m }).then(
                    (ok) => ok && onClose(),
                  )
                }
              >
                {t('payers.ask')}
              </Button>
            }
          />
        ))}
      </View>
      {!payer && (
        <View style={{ gap: 6 }}>
          <Text look="small">{t('payers.since')}</Text>
          <Wrap label={t('payers.since')}>
            {starts.map((m) => (
              <Chip key={m} on={m === since} onPress={() => setSince(m)}>
                {monthName(m)}
              </Chip>
            ))}
          </Wrap>
        </View>
      )}
      <Button
        disabled={saving || !name.trim() || !cents || cents <= 0n || !categoryId || !account}
        onPress={() => void save()}
      >
        {t('save')}
      </Button>
      {month && onPaid && (
        <Button kind="second" onPress={() => onPaid(month)}>
          {t('payers.record')}
        </Button>
      )}
      {payer && (
        <View style={{ gap: 6 }}>
          <Button kind="second" disabled={saving} onPress={() => void remove()}>
            {t('payers.remove')}
          </Button>
          <Text look="small">{t('payers.removeHint')}</Text>
        </View>
      )}
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
