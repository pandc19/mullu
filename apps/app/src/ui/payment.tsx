import { formatMinor, newId, parseMinor, sameCharges, totalOf } from '@mullu/core';
import type { ChangePreview, Payment, PaymentChange, PaymentScope } from '@mullu/schemas';
import { scopes } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, call } from '../lib/api';
import { useBook } from '../lib/book';
import { useRuleChange } from '../lib/rules';
import { money, useText } from '../lib/text';
import { RecordBadge } from './badge';
import { ChargesRow, ChargesSheet } from './charges';
import { DateSheet } from './date-sheet';
import { Button, Field, Row, Sheet, Text } from './kit';
import { PaidBackRow, PaidBackSheet } from './paid-back';
import { AccountSheet, CategorySheet } from './pickers';
import { useColors } from './theme';

/** The amount of a payment, marked when it is money that comes in. */
export function PaymentAmount({ payment }: { payment: Payment }) {
  const c = useColors();
  const { book } = useBook();
  const income = payment.type === 'income';
  return (
    <Text look="number" style={income ? { color: c.income } : undefined}>
      {income ? '+' : ''}
      {money(payment.total, book.workspace.currency)}
    </Text>
  );
}

/** Payments that are late or coming soon. Tapping one lets you record, change or skip it. */
export function Upcoming({ payments }: { payments: Payment[] }) {
  const { t, day } = useText();
  const { book } = useBook();
  const [open, setOpen] = useState<Payment | null>(null);
  const account = (id: string | null) => book.accounts.find((a) => a.id === id);
  return (
    <>
      {payments.map((p) => (
        <Row
          key={`${p.ruleId} ${p.seq}`}
          title={p.name}
          detail={[
            p.date <= book.today && t('payment.due'),
            day(p.date, book.today),
            account(p.accountId)?.name,
          ]
            .filter(Boolean)
            .join(', ')}
          recurring
          start={
            <RecordBadge name={p.name} from={account(p.accountId)} to={account(p.toAccountId)} />
          }
          end={<PaymentAmount payment={p} />}
          onPress={() => setOpen(p)}
        />
      ))}
      {open && <PaymentSheet payment={open} link onClose={() => setOpen(null)} />}
    </>
  );
}

type Step = 'main' | 'date' | 'account' | 'to' | 'category' | 'charges' | 'paid' | 'scope';

/** One payment of a series: record it, change it, skip it or bring it back. */
export function PaymentSheet({
  payment,
  link,
  onClose,
}: {
  payment: Payment;
  /** Offers to open the whole series, where it is not already on screen. */
  link?: boolean;
  onClose: () => void;
}) {
  const { t, day, category: nameOf } = useText();
  const { book, saving } = useBook();
  const router = useRouter();
  const send = useRuleChange();
  const record = useRef(newId());
  const [step, setStep] = useState<Step>('main');
  const [text, setText] = useState(formatMinor(BigInt(payment.amount)).replaceAll(',', ''));
  const [date, setDate] = useState(payment.date);
  const [accountId, setAccount] = useState(payment.accountId);
  const [toId, setTo] = useState(payment.toAccountId);
  const [categoryId, setCategory] = useState(payment.categoryId);
  const [charges, setCharges] = useState(payment.charges);
  const [reason, setReason] = useState(payment.skipReason ?? '');
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [scope, setScope] = useState<PaymentScope>('one');
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState(false);

  const path = `/rules/${payment.ruleId}/payments/${payment.seq}`;
  const posted = payment.status === 'posted';
  const late = !posted && payment.date <= book.today;
  const typed = parseMinor(text);
  const cents =
    typed && typed > 0n && totalOf(payment.type, typed, charges) > 0n ? typed : undefined;
  const changes: PaymentChange = {
    ...(cents !== undefined && String(cents) !== payment.amount ? { amount: String(cents) } : {}),
    ...(date !== payment.date ? { date } : {}),
    ...(accountId !== payment.accountId ? { accountId } : {}),
    ...(toId && toId !== payment.toAccountId ? { toAccountId: toId } : {}),
    ...(categoryId && categoryId !== payment.categoryId ? { categoryId } : {}),
    ...(sameCharges(charges, payment.charges) ? {} : { charges }),
  };
  const changed = Object.keys(changes).length > 0;
  const account = (id: string | null) => book.accounts.find((a) => a.id === id);
  const category = book.categories.find((c) => c.id === categoryId);
  const act = async (action: string, body: object, message: string) => {
    if (await send(payment.ruleId, 'POST', `${path}/${action}`, body, message)) onClose();
  };

  const ask = async () => {
    setProblem('');
    setAsking(true);
    try {
      const found = await call<ChangePreview>('POST', `${path}/preview`, changes);
      const usual = posted ? 'one' : 'future';
      setPreview(found);
      setScope('error' in found[usual] ? 'one' : usual);
      setStep('scope');
    } catch (error) {
      setProblem(t(`error.${error instanceof ApiError ? error.code : 'unexpected'}`));
    } finally {
      setAsking(false);
    }
  };
  const recordIt = () =>
    act(
      'record',
      { record: record.current, ...changes, ...(date > book.today ? { date: book.today } : {}) },
      t('payment.recorded'),
    );
  const back = () => setStep('main');

  if (step === 'date') {
    return (
      <DateSheet
        value={date}
        today={book.today}
        anyDay={!posted}
        onPick={(picked) => {
          setDate(picked);
          back();
        }}
        onClose={back}
      />
    );
  }
  if (step === 'account' || step === 'to') {
    return (
      <AccountSheet
        value={step === 'to' ? toId : accountId}
        not={step === 'to' ? accountId : toId}
        onPick={(picked) => {
          (step === 'to' ? setTo : setAccount)(picked);
          back();
        }}
        onClose={back}
      />
    );
  }
  if (step === 'category' && payment.type !== 'transfer') {
    return (
      <CategorySheet type={payment.type} value={categoryId} onPick={setCategory} onClose={back} />
    );
  }
  if (step === 'charges' && payment.type !== 'transfer') {
    return (
      <ChargesSheet
        type={payment.type}
        amount={typed ?? 0n}
        value={charges}
        onDone={(picked) => {
          setCharges(picked);
          back();
        }}
        onClose={back}
      />
    );
  }
  if (step === 'paid' && payment.recordId && payment.categoryId) {
    return (
      <PaidBackSheet
        expense={{ id: payment.recordId, name: payment.name, categoryId: payment.categoryId }}
        total={payment.total}
        paid={payment.paidBack}
        accountId={payment.accountId}
        onClose={back}
        onDone={onClose}
      />
    );
  }
  if (step === 'scope' && preview) {
    return (
      <Sheet title={t('scope.title')} detail={payment.name} onClose={onClose}>
        <View role="radiogroup" aria-label={t('scope.title')} style={{ gap: 8 }}>
          {scopes.map((s) => {
            const found = preview[s];
            const detail =
              'error' in found
                ? t(`error.${found.error}`)
                : s === 'one'
                  ? day(payment.date, book.today)
                  : found.past === 0
                    ? t('scope.past0')
                    : found.past === 1
                      ? t('scope.past1')
                      : t('scope.past', found.past);
            return (
              <Choice
                key={s}
                title={t(`scope.${s}`)}
                detail={detail}
                on={scope === s}
                disabled={'error' in found}
                onPress={() => setScope(s)}
              />
            );
          })}
        </View>
        <Button
          disabled={saving || 'error' in preview[scope]}
          onPress={() => void act('edit', { scope, ...changes }, t('category.saved'))}
        >
          {t('payment.change')}
        </Button>
        <Button kind="second" onPress={back}>
          {t('back')}
        </Button>
      </Sheet>
    );
  }

  const title = `${payment.name}, ${day(payment.date, book.today)}`;
  const seeAll = link && (
    <Button
      kind="second"
      onPress={() => {
        onClose();
        router.navigate(`/recurring/${payment.ruleId}`);
      }}
    >
      {t('payment.seeAll')}
    </Button>
  );
  if (payment.status === 'skipped') {
    const said = reason.trim() !== (payment.skipReason ?? '');
    return (
      <Sheet title={title} detail={t('payment.skipped')} onClose={onClose}>
        <Field
          label={t('payment.reason')}
          value={reason}
          onChangeText={setReason}
          placeholder={t('payment.reasonPlaceholder')}
        />
        {said && (
          <Button
            disabled={saving}
            onPress={() => void act('skip', { reason: reason.trim() }, t('category.saved'))}
          >
            {t('save')}
          </Button>
        )}
        <Button
          kind={said ? 'second' : 'main'}
          disabled={saving}
          onPress={() => void act('restore', {}, t('home.restored'))}
        >
          {t('payment.restore')}
        </Button>
        <Button kind="second" onPress={onClose}>
          {t('close')}
        </Button>
      </Sheet>
    );
  }

  const value = (words: string | undefined) => <Text look="quiet">{words}</Text>;
  const canRecord = !saving && cents !== undefined;
  const save = (kind: 'main' | 'second') => (
    <Button
      kind={kind}
      disabled={!changed || saving || asking || cents === undefined}
      onPress={() => void ask()}
    >
      {t('payment.change')}
    </Button>
  );
  return (
    <Sheet
      title={title}
      detail={t(posted ? 'payment.recorded' : late ? 'payment.due' : 'payment.upcoming')}
      onClose={onClose}
    >
      <Field
        label={t('payment.amount')}
        value={text}
        onChangeText={setText}
        inputMode="decimal"
        selectTextOnFocus
      />
      <View>
        <Row
          title={t('add.date')}
          end={value(day(date, book.today))}
          onPress={() => setStep('date')}
        />
        <Row
          title={t(payment.type === 'transfer' ? 'add.from' : 'payment.account')}
          end={value(account(accountId)?.name)}
          onPress={() => setStep('account')}
        />
        {payment.type === 'transfer' ? (
          <Row title={t('add.to')} end={value(account(toId)?.name)} onPress={() => setStep('to')} />
        ) : (
          <Row
            title={t('payment.category')}
            end={value(nameOf(category))}
            onPress={() => setStep('category')}
          />
        )}
        {payment.type !== 'transfer' && (
          <ChargesRow
            type={payment.type}
            amount={typed ?? 0n}
            charges={charges}
            onPress={() => setStep('charges')}
          />
        )}
        {payment.type === 'expense' && payment.recordId && !changed && (
          <PaidBackRow
            total={payment.total}
            paid={payment.paidBack}
            onPress={() => setStep('paid')}
          />
        )}
      </View>
      {problem ? <Text role="alert">{problem}</Text> : null}
      {late && (
        <Button disabled={!canRecord} onPress={() => void recordIt()}>
          {t('payment.record')}
        </Button>
      )}
      {(!late || changed) && save(late ? 'second' : 'main')}
      {!late && !posted && (
        <Button kind="second" disabled={!canRecord} onPress={() => void recordIt()}>
          {t('payment.recordNow')}
        </Button>
      )}
      <Button
        kind="second"
        disabled={saving}
        onPress={() =>
          void act('skip', {}, t(posted ? 'payment.deletedNow' : 'payment.skippedNow'))
        }
      >
        {t(posted ? 'payment.delete' : 'payment.skip')}
      </Button>
      {seeAll}
      <Button kind="second" onPress={onClose}>
        {t('close')}
      </Button>
    </Sheet>
  );
}

function Choice({
  title,
  detail,
  on,
  disabled,
  onPress,
}: {
  title: string;
  detail: string;
  on: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onPress={onPress}
      style={{
        padding: 14,
        gap: 2,
        borderRadius: 16,
        borderWidth: 2,
        borderColor: on ? c.action : c.fill,
        backgroundColor: c.fill,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text look="bold">{title}</Text>
      <Text look="small">{detail}</Text>
    </Pressable>
  );
}
