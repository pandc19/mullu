import { formatMinor, parseMinor } from '@mullu/core';
import type { Payment, RuleDetail } from '@mullu/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../../lib/book';
import { useRule, useRuleChange } from '../../lib/rules';
import { useText } from '../../lib/text';
import { DateSheet } from '../../ui/date-sheet';
import { Ask } from '../../ui/guide';
import { Button, Field, Heading, Page, Row, Sheet, Text } from '../../ui/kit';
import { usePaidBack } from '../../ui/paid-back';
import { PaymentAmount, PaymentSheet } from '../../ui/payment';
import { AutoChips, RepeatChips } from '../../ui/repeat';

const PAST = 6;
const NEXT = 3;

/** One recurring payment: what is coming, what was paid and what was skipped. */
export default function RecurringPayment() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, day, category } = useText();
  const { book, saving } = useBook();
  const { data: rule, error, refetch } = useRule(id);
  const send = useRuleChange();
  const paidBack = usePaidBack();
  const [open, setOpen] = useState<Payment | null>(null);
  const [editing, setEditing] = useState(false);
  const [older, setOlder] = useState(false);

  if (!rule) {
    return (
      <Page>
        <Heading title={t('rules.title')} back="/recurring" />
        {error && (
          <View style={{ gap: 12 }}>
            <Text role="alert">{t('error.not-found')}</Text>
            <Button onPress={() => void refetch()}>{t('retry')}</Button>
          </View>
        )}
      </Page>
    );
  }

  const isPast = (p: Payment) =>
    p.status === 'posted' || (p.date <= book.today && p.status === 'skipped');
  const past = rule.payments.filter(isPast).reverse();
  const late = rule.payments.filter((p) => p.status === 'pending' && p.date <= book.today);
  const next = rule.payments.filter((p) => !isPast(p) && p.date > book.today).slice(0, NEXT);
  const row = (p: Payment) => {
    const account = book.accounts.find((a) => a.id === p.accountId)?.name;
    const detail =
      p.status === 'skipped'
        ? [t('payment.skipped'), p.skipReason].filter(Boolean).join(': ')
        : p.status === 'posted'
          ? [
              category(book.categories.find((c) => c.id === p.categoryId)),
              account,
              paidBack(p.total, p.paidBack),
            ]
              .filter(Boolean)
              .join(', ')
          : t(p.date <= book.today ? 'payment.due' : 'payment.upcoming');
    return (
      <View key={p.seq} style={p.status === 'skipped' && { opacity: 0.6 }}>
        <Row
          title={day(p.date, book.today)}
          detail={detail}
          end={<PaymentAmount payment={p} />}
          onPress={() => setOpen(p)}
        />
      </View>
    );
  };
  return (
    <Page>
      <Heading title={rule.name} back="/recurring">
        <Button kind="plain" onPress={() => setEditing(true)}>
          {t('edit')}
        </Button>
      </Heading>
      <Text look="quiet">
        {rule.stopped
          ? t('rules.stoppedHint')
          : `${t(`repeat.${rule.repeat}`)}. ${t(rule.auto ? 'repeat.auto' : 'repeat.askMe')}`}
      </Text>
      {rule.stopped && (
        <Button
          style={{ marginTop: 12 }}
          disabled={saving}
          onPress={() => void send(id, 'POST', `/rules/${id}/resume`, {}, t('rules.resumed'))}
        >
          {t('rules.resume')}
        </Button>
      )}
      {late.length + next.length > 0 && (
        <>
          <Text look="heading" style={{ marginTop: 20 }}>
            {t('rules.comingUp')}
          </Text>
          {[...late, ...next].map(row)}
        </>
      )}
      <Text look="heading" style={{ marginTop: 20 }}>
        {t('rules.past')}
      </Text>
      {past.length ? (
        (older ? past : past.slice(0, PAST)).map(row)
      ) : (
        <Text look="small">{t('rules.noPast')}</Text>
      )}
      {!older && past.length > PAST && (
        <Button kind="plain" onPress={() => setOlder(true)}>
          {t('rules.olderOnes', past.length - PAST)}
        </Button>
      )}
      <Ask topic="oneMonth" />
      {open && <PaymentSheet payment={open} onClose={() => setOpen(null)} />}
      {editing && <EditRuleSheet rule={rule} onClose={() => setEditing(false)} />}
    </Page>
  );
}

/** What it is from the next payment on. What was paid never changes here. */
function EditRuleSheet({ rule, onClose }: { rule: RuleDetail; onClose: () => void }) {
  const { t, day } = useText();
  const { book, saving } = useBook();
  const router = useRouter();
  const send = useRuleChange();
  const next = rule.next;
  const typedNow = next ? formatMinor(BigInt(next.amount)).replaceAll(',', '') : '';
  const [name, setName] = useState(rule.name);
  const [amount, setAmount] = useState(typedNow);
  const [date, setDate] = useState(next?.date ?? book.today);
  const [repeat, setRepeat] = useState(rule.repeat);
  const [auto, setAuto] = useState(rule.auto);
  const [picking, setPicking] = useState(false);
  const cents = parseMinor(amount);
  const valid = name.trim() && (!next || (cents && cents > 0n));
  const later =
    next && (repeat !== rule.repeat || date !== next.date || String(cents) !== next.amount);
  const clears =
    repeat !== rule.repeat &&
    rule.payments.some((p) => p.status === 'skipped' && p.date > book.today);
  const save = async () => {
    const body = {
      name: name.trim(),
      ...(next && cents && String(cents) !== next.amount ? { amount: String(cents) } : {}),
      ...(next && date !== next.date ? { date } : {}),
      ...(repeat === rule.repeat ? {} : { repeat }),
      ...(auto === rule.auto ? {} : { auto }),
    };
    if (await send(rule.id, 'PATCH', `/rules/${rule.id}`, body, t('category.saved'))) onClose();
  };
  const stop = async () => {
    if (await send(rule.id, 'POST', `/rules/${rule.id}/stop`, {}, t('rules.stopped'))) onClose();
  };
  const remove = async () => {
    if (await send(rule.id, 'POST', `/rules/${rule.id}/delete`, {}, t('rules.deleted')))
      router.replace('/recurring');
  };

  if (picking) {
    return (
      <DateSheet
        value={date}
        today={book.today}
        anyDay
        onPick={(picked) => {
          setDate(picked);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    );
  }
  return (
    <Sheet title={t('rules.edit')} onClose={onClose}>
      <Field label={t('name')} value={name} onChangeText={setName} />
      {next && (
        <>
          <Field
            label={t('rules.nextAmount')}
            value={amount}
            onChangeText={setAmount}
            inputMode="decimal"
            selectTextOnFocus
          />
          <Row
            title={t('rules.nextDate')}
            end={<Text look="quiet">{day(date, book.today)}</Text>}
            onPress={() => setPicking(true)}
          />
        </>
      )}
      {!rule.stopped && (
        <>
          <RepeatChips value={repeat} onPick={(picked) => picked && setRepeat(picked)} />
          {later && (
            <Text look="small">
              {t('rules.repeatHint')}
              {clears ? ` ${t('rules.repeatClears')}` : ''}
            </Text>
          )}
          <AutoChips auto={auto} onPick={setAuto} />
        </>
      )}
      <Button onPress={() => void save()} disabled={saving || !valid}>
        {t('save')}
      </Button>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {!rule.stopped && (
            <Button kind="second" style={{ flex: 1 }} onPress={() => void stop()} disabled={saving}>
              {t('rules.stop')}
            </Button>
          )}
          <Button kind="second" style={{ flex: 1 }} onPress={() => void remove()} disabled={saving}>
            {t('delete')}
          </Button>
        </View>
        <Text look="small">{t(rule.stopped ? 'rules.deleteHint' : 'rules.stopHint')}</Text>
      </View>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
