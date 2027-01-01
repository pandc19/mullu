import { formatMinor, newId, parseMinor, sameCharges, totalOf } from '@mullu/core';
import type { Charge } from '@mullu/core';
import type { LedgerRecord, RecordChange, Repeat, Share, SharesChange } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { noteText, paidByOthers } from '../lib/entry';
import { useRuleChange } from '../lib/rules';
import type { Split } from '../lib/split';
import { partsOf, splitFrom } from '../lib/split';
import { money, useText } from '../lib/text';
import { ChargesRow, ChargesSheet } from './charges';
import { DateSheet } from './date-sheet';
import { NewPlan, PlanSheet } from './installments';
import { Button, Field, Row, Sheet, Text } from './kit';
import { PaidBackRow, PaidBackSheet, PaidForSheet } from './paid-back';
import type { PaidFor } from './paid-back';
import { AccountSheet, CategorySheet } from './pickers';
import { RepeatChips } from './repeat';
import { SplitSheet } from './split';

/** Not refunds, corrections, or records without an account. */
const repeatable = (r: LedgerRecord) =>
  r.type !== 'adjustment' && r.accountId !== null && r.paysBack === null && BigInt(r.amount) > 0n;

const plain = (cents: string) => formatMinor(BigInt(cents)).replaceAll(',', '');

/** A saved record: change it, make it repeat or delete it. */
export function RecordSheet({
  record,
  detail,
  onClose,
}: {
  record: LedgerRecord;
  detail: string;
  onClose: () => void;
}) {
  const { t, day, category: nameOf, recordName } = useText();
  const { book, change, saving } = useBook();
  const send = useRuleChange();
  const [step, setStep] = useState<
    | 'main'
    | 'date'
    | 'account'
    | 'to'
    | 'category'
    | 'charges'
    | 'paid'
    | 'split'
    | 'expense'
    | 'repeat'
    | 'plan'
  >('main');
  // Money returned has a negative amount, which can't be typed.
  const fixed = BigInt(record.amount) <= 0n;
  const [text, setText] = useState(fixed ? '' : plain(record.amount));
  const [name, setName] = useState(record.name);
  const [date, setDate] = useState(record.date);
  const [accountId, setAccount] = useState(record.accountId);
  const [toId, setTo] = useState(record.toAccountId);
  const [categoryId, setCategory] = useState(record.categoryId);

  // Money that came in for a whole category has no expense, and is in that spending category.
  const spending =
    record.type === 'income' &&
    book.categories.find((c) => c.id === record.categoryId)?.type === 'expense';
  const paidFor: PaidFor | null =
    record.paysBack ?? (spending ? { id: null, name: '', categoryId: record.categoryId } : null);
  const [paysBack, setPaysBack] = useState(paidFor);
  // A transfer has at most one fee, which is changed like any other charge.
  const before: Charge[] =
    record.fee && record.categoryId
      ? [{ categoryId: record.categoryId, cents: record.fee }]
      : record.charges;
  const [charges, setCharges] = useState(before);

  const isTransfer = record.type === 'transfer';
  const chargedAs =
    record.type === 'adjustment' || record.type === 'installment' ? 'expense' : record.type;
  const plan = book.installments.find((p) => p.id === record.plan?.id);
  const card = book.accounts.find((a) => a.id === record.accountId && a.kind === 'card');
  const title = `${recordName(record, book)}, ${money(record.total, book.workspace.currency)}`;
  const account = (id: string | null) => book.accounts.find((a) => a.id === id)?.name;
  const back = () => setStep('main');
  const others = paidByOthers(book.categories);

  const typed = fixed ? BigInt(record.amount) : parseMinor(text);
  const ready =
    typed !== undefined && (fixed || (typed > 0n && totalOf(chargedAs, typed, charges) > 0n));
  const feeIn = (list: Charge[]) => {
    const fee = list.find((c) => 'cents' in c);
    return fee ? { amount: fee.cents, categoryId: fee.categoryId } : null;
  };
  // Each change with what it was before, for Undo.
  const edits: [RecordChange, RecordChange][] = [];
  if (ready && String(typed) !== record.amount)
    edits.push([{ amount: String(typed) }, { amount: record.amount }]);
  if (name.trim() !== record.name) edits.push([{ name: name.trim() }, { name: record.name }]);
  if (date !== record.date) edits.push([{ date }, { date: record.date }]);
  if (accountId && record.accountId && accountId !== record.accountId)
    edits.push([{ accountId }, { accountId: record.accountId }]);
  if (isTransfer) {
    if (toId && record.toAccountId && toId !== record.toAccountId)
      edits.push([{ toAccountId: toId }, { toAccountId: record.toAccountId }]);
  } else if (
    paysBack?.id !== paidFor?.id ||
    (paysBack && !paysBack.id && paysBack.categoryId !== paidFor?.categoryId)
  ) {
    // For nothing in particular it is income again, and needs an income category.
    const link = (to: PaidFor | null, income: string | null): RecordChange => {
      const category = to ? to.categoryId : income;
      return to?.id
        ? { paysBack: to.id }
        : { paysBack: null, ...(category ? { categoryId: category } : {}) };
    };
    edits.push([link(paysBack, categoryId), link(paidFor, record.categoryId)]);
  } else if (categoryId && record.categoryId && categoryId !== record.categoryId) {
    edits.push([{ categoryId }, { categoryId: record.categoryId }]);
  }

  if (!sameCharges(charges, before))
    edits.push(
      isTransfer
        ? [{ fee: feeIn(charges) }, { fee: feeIn(before) }]
        : [{ charges }, { charges: before }],
    );

  const path = `/records/${record.id}`;
  const save = async () => {
    if (!ready || !edits.length) return;
    const all = (which: 0 | 1) =>
      Object.assign({}, ...edits.map((pair) => pair[which])) as RecordChange;
    const undo = () => void change('PATCH', path, all(1), { message: t('record.undone') });
    if (await change('PATCH', path, all(0), { message: t('category.saved'), undo })) onClose();
  };
  const remove = async () => {
    const undo = () =>
      void change('POST', `${path}/restore`, undefined, { message: t('home.restored') });
    if (await change('POST', `${path}/delete`, undefined, { message: t('home.deleted'), undo }))
      onClose();
  };
  // What others paid already is not split again.
  const toSplit = BigInt(record.total) - BigInt(record.paidBack?.total ?? 0);
  const saveSplit = async (split: Split) => {
    const parts = partsOf(split, toSplit);
    if (split.people.length && !parts) return;
    const body = (shares: Share[]): SharesChange => ({ shares });
    const undo = () =>
      void change('PUT', `${path}/shares`, body(record.owed), { message: t('record.undone') });
    const done = { message: t('category.saved'), undo };
    if (await change('PUT', `${path}/shares`, body(parts?.shares ?? []), done)) onClose();
  };
  const makeRepeat = async (repeat: Repeat) => {
    const id = newId();
    const body = { id, repeat, auto: true, name: recordName(record, book) };
    const message = t('repeat.saved', body.name, t(`repeat.${repeat}`).toLowerCase());
    if (await send(id, 'POST', `${path}/repeat`, body, message)) onClose();
  };

  if (step === 'date') {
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
  if (step === 'category' && (record.type === 'expense' || record.type === 'income')) {
    return (
      <CategorySheet type={record.type} value={categoryId} onPick={setCategory} onClose={back} />
    );
  }
  if (step === 'charges') {
    return (
      <ChargesSheet
        type={chargedAs}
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
  if (step === 'paid' && record.categoryId) {
    return (
      <PaidBackSheet
        expense={{ id: record.id, name: record.name, categoryId: record.categoryId }}
        total={record.total}
        paid={record.paidBack}
        owed={record.owed}
        accountId={record.accountId}
        onClose={back}
        onDone={onClose}
      />
    );
  }
  if (step === 'split') {
    return (
      <SplitSheet
        total={toSplit}
        value={splitFrom(record.owed, toSplit)}
        onDone={(split) => void saveSplit(split)}
        onClose={back}
      />
    );
  }
  if (step === 'expense') {
    return (
      <PaidForSheet
        value={paysBack}
        onPick={(picked) => {
          setPaysBack(picked);
          if (!picked) setCategory(others?.id ?? null);
          back();
        }}
        onClose={back}
      />
    );
  }
  if (step === 'plan' && plan) return <PlanSheet plan={plan} onClose={onClose} />;
  if (step === 'plan' && card) {
    return (
      <NewPlan
        card={card}
        purchases={[{ id: record.id, date: record.date, total: record.total }]}
        onClose={back}
        onDone={onClose}
      />
    );
  }
  if (step === 'repeat') {
    return (
      <Sheet title={t('repeat.ask')} detail={title} onClose={back}>
        <RepeatChips value={null} onPick={(repeat) => repeat && void makeRepeat(repeat)} />
        <Button kind="second" onPress={back}>
          {t('back')}
        </Button>
      </Sheet>
    );
  }

  const value = (words: string | undefined) => <Text look="quiet">{words}</Text>;
  const end = (
    <>
      <Button kind="second" disabled={saving} onPress={() => void remove()}>
        {t('delete')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('close')}
      </Button>
    </>
  );
  if (record.type === 'adjustment' || record.type === 'installment') {
    return (
      <Sheet title={title} detail={detail} onClose={onClose}>
        {end}
      </Sheet>
    );
  }
  const category = book.categories.find((c) => c.id === categoryId);
  const ask = noteText(category);
  // What others pay for an expense has no fee, so it is one or the other.
  const forOne =
    record.type === 'income' && !charges.length && (paysBack || category?.id === others?.id);
  return (
    <Sheet title={title} onClose={onClose}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {!fixed && (
          <Field
            label={t('payment.amount')}
            value={text}
            onChangeText={setText}
            inputMode="decimal"
            selectTextOnFocus
            containerStyle={{ flex: 1 }}
          />
        )}
      </View>
      <Field
        label={t(ask.label === 'add.who' || paysBack ? 'add.who' : 'record.note')}
        value={name}
        onChangeText={setName}
        placeholder={t(paysBack ? 'add.whoPlaceholder' : ask.placeholder)}
        onSubmitEditing={() => void save()}
      />
      <View>
        <Row
          title={t('add.date')}
          end={value(day(date, book.today))}
          onPress={() => setStep('date')}
        />
        {record.accountId && (
          <Row
            title={t(isTransfer ? 'add.from' : 'payment.account')}
            end={value(account(accountId))}
            onPress={() => setStep('account')}
          />
        )}
        {isTransfer ? (
          <Row title={t('add.to')} end={value(account(toId))} onPress={() => setStep('to')} />
        ) : paysBack ? null : (
          <Row
            title={t('payment.category')}
            end={value(nameOf(category))}
            onPress={() => setStep('category')}
          />
        )}
        {!fixed && !forOne && (
          <ChargesRow
            type={chargedAs}
            amount={typed ?? 0n}
            charges={charges}
            onPress={() => setStep('charges')}
          />
        )}
        {forOne && (
          <Row
            title={t('back.which')}
            end={value(
              paysBack
                ? paysBack.name || nameOf(book.categories.find((c) => c.id === paysBack.categoryId))
                : t('back.choose'),
            )}
            onPress={() => setStep('expense')}
          />
        )}
        {record.type === 'expense' &&
          !fixed &&
          record.categoryId &&
          !edits.length &&
          toSplit > 0n && (
            <Row
              title={t('split.action')}
              detail={record.owed
                .map((s) => `${s.name} ${money(s.amount, book.workspace.currency)}`)
                .join(', ')}
              end={value(t(record.owed.length ? 'edit' : 'add'))}
              onPress={() => setStep('split')}
            />
          )}
        {record.type === 'expense' && !fixed && record.categoryId && !edits.length && (
          <PaidBackRow
            total={record.total}
            paid={record.paidBack}
            onPress={() => setStep('paid')}
          />
        )}
        {record.type === 'expense' &&
          !fixed &&
          record.categoryId &&
          !edits.length &&
          (plan ?? card) && (
            <Row
              title={t(plan ? 'installment.title' : 'installment.action')}
              end={value(plan ? t('installment.number', plan.done, plan.count) : t('add'))}
              onPress={() => setStep('plan')}
            />
          )}
        {/* It starts from what is saved, so changes come first. */}
        {repeatable(record) && !plan && !paidFor && !edits.length && (
          <Row
            title={t('repeat.ask')}
            end={value(t('repeat.once'))}
            onPress={() => setStep('repeat')}
          />
        )}
      </View>
      <Button disabled={saving || !ready || !edits.length} onPress={() => void save()}>
        {t('payment.change')}
      </Button>
      {end}
    </Sheet>
  );
}
