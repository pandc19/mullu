import type { Payment, RuleDetail } from '@mullu/schemas';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../../lib/book';
import { useRule, useRuleChange } from '../../lib/rules';
import { useText } from '../../lib/text';
import { Button, Field, Heading, Page, Row, Sheet, Text } from '../../ui/kit';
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
          ? [category(book.categories.find((c) => c.id === p.categoryId)), account]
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
      {open && <PaymentSheet payment={open} onClose={() => setOpen(null)} />}
      {editing && <EditRuleSheet rule={rule} onClose={() => setEditing(false)} />}
    </Page>
  );
}

function EditRuleSheet({ rule, onClose }: { rule: RuleDetail; onClose: () => void }) {
  const { t } = useText();
  const { book, saving } = useBook();
  const send = useRuleChange();
  const [name, setName] = useState(rule.name);
  const [repeat, setRepeat] = useState(rule.repeat);
  const [auto, setAuto] = useState(rule.auto);
  const clears = rule.payments.some((p) => p.status === 'skipped' && p.date > book.today);
  const save = async () => {
    const body = {
      name: name.trim(),
      ...(repeat === rule.repeat ? {} : { repeat }),
      ...(auto === rule.auto ? {} : { auto }),
    };
    if (await send(rule.id, 'PATCH', `/rules/${rule.id}`, body, t('category.saved'))) onClose();
  };
  const stop = async () => {
    if (await send(rule.id, 'POST', `/rules/${rule.id}/stop`, {}, t('rules.stopped'))) onClose();
  };
  return (
    <Sheet title={t('rules.edit')} onClose={onClose}>
      <Field label={t('name')} value={name} onChangeText={setName} />
      {!rule.stopped && (
        <>
          <RepeatChips value={repeat} onPick={(picked) => picked && setRepeat(picked)} />
          {repeat !== rule.repeat && (
            <Text look="small">
              {t('rules.repeatHint')}
              {clears ? ` ${t('rules.repeatClears')}` : ''}
            </Text>
          )}
          <AutoChips auto={auto} onPick={setAuto} />
        </>
      )}
      <Button onPress={() => void save()} disabled={saving || !name.trim()}>
        {t('save')}
      </Button>
      {!rule.stopped && (
        <View style={{ gap: 6 }}>
          <Button kind="second" onPress={() => void stop()} disabled={saving}>
            {t('rules.stop')}
          </Button>
          <Text look="small">{t('rules.stopHint')}</Text>
        </View>
      )}
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
