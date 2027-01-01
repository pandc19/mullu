import { addMonths, formatMinor, newId, sum } from '@mullu/core';
import type { Account, InstallmentPlan, NewInstallments, PlanChange } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook, useHistory } from '../lib/book';
import { chargeCategories } from '../lib/entry';
import type { Deferral } from '../lib/installments';
import { firstMonthOf, monthsToCome, termsOf } from '../lib/installments';
import { money, useText } from '../lib/text';
import { Button, Check, Chip, Field, Row, Sheet, Text, Wrap } from './kit';
import { CategorySheet } from './pickers';

const counts = [3, 6, 9, 12, 18, 24];

/** In how many months, and what the bank asks for in each. */
export function InstallmentsSheet({
  card,
  total,
  bought,
  value,
  onDone,
  onRemove,
  onClose,
}: {
  card: Account;
  total: bigint;
  /** The day of the purchase, or of the last one. */
  bought: string;
  value: Deferral | null;
  onDone: (deferral: Deferral) => void;
  /** Only when it is already in installments. */
  onRemove?: () => void;
  onClose: () => void;
}) {
  const { t, monthName, category: nameOf } = useText();
  const { book, saving } = useBook();
  const [picked, setPicked] = useState<Deferral>(
    value ?? {
      count: 0,
      monthly: '',
      first: null,
      categoryId: chargeCategories(book.categories).cost ?? '',
    },
  );
  const [other, setOther] = useState(
    value && !counts.includes(value.count) ? String(value.count) : null,
  );
  const [choosing, setChoosing] = useState(false);
  const set = (change: Partial<Deferral>) => setPicked({ ...picked, ...change });
  const show = (cents: bigint) => money(cents, card.currency);
  const plan = termsOf(picked, total, bought, card);
  const chosen = picked.count >= 2;
  const first = plan?.terms.first ?? picked.first ?? firstMonthOf(bought, card);
  const firsts = [0, 1, 2, 3].map((n) => addMonths(`${bought.slice(0, 7)}-01`, n).slice(0, 7));
  if (!firsts.includes(first)) firsts.push(first);
  if (choosing) {
    return (
      <CategorySheet
        type="expense"
        value={picked.categoryId}
        onPick={(categoryId) => set({ categoryId })}
        onClose={() => setChoosing(false)}
      />
    );
  }
  return (
    <Sheet title={t('installment.count')} detail={`${show(total)}, ${card.name}`} onClose={onClose}>
      <Wrap label={t('installment.count')}>
        {counts.map((n) => (
          <Chip
            key={n}
            on={other === null && picked.count === n}
            onPress={() => {
              setOther(null);
              set({ count: n });
            }}
          >
            {n}
          </Chip>
        ))}
        <Chip
          on={other !== null}
          onPress={() => {
            setOther('');
            set({ count: 0 });
          }}
        >
          {t('installment.other')}
        </Chip>
      </Wrap>
      {other !== null && (
        <Field
          label={t('installment.otherCount')}
          autoFocus={other === ''}
          value={other}
          onChangeText={(text) => {
            setOther(text);
            set({ count: /^\d{1,3}$/.test(text.trim()) ? Number(text) : 0 });
          }}
          inputMode="numeric"
          maxLength={3}
        />
      )}
      {chosen && (
        <>
          <Field
            label={t('installment.monthly')}
            value={picked.monthly}
            onChangeText={(monthly) => set({ monthly })}
            inputMode="decimal"
            placeholder={formatMinor(total / BigInt(picked.count))}
            maxLength={12}
            selectTextOnFocus
          />
          <Text look="small">{t('installment.monthlyHint')}</Text>
          <Text look="small">{t('installment.first')}</Text>
          <Wrap label={t('installment.first')}>
            {firsts.map((m) => (
              <Chip key={m} on={m === first} onPress={() => set({ first: m })}>
                {monthName(m)}
              </Chip>
            ))}
          </Wrap>
          {plan ? (
            <>
              <View>
                <Text look="bold">{t('installment.each', picked.count, show(plan.each))}</Text>
                <Text look="small">
                  {plan.interest
                    ? t('installment.interest', show(plan.interest))
                    : t('installment.noInterest')}
                </Text>
              </View>
              {plan.interest > 0n && (
                <Row
                  title={t('installment.interestIn')}
                  end={
                    <Text look="quiet">
                      {nameOf(book.categories.find((c) => c.id === picked.categoryId))}
                    </Text>
                  }
                  onPress={() => setChoosing(true)}
                />
              )}
              <Text look="small">{t('installment.counts')}</Text>
            </>
          ) : (
            <Text look="bold" role="alert">
              {t('installment.low', picked.count, `$${picked.monthly.trim() || '0'}`, show(total))}
            </Text>
          )}
        </>
      )}
      <Button disabled={saving || !plan} onPress={() => onDone(picked)}>
        {t('done')}
      </Button>
      {value && onRemove && (
        <Button kind="second" onPress={onRemove}>
          {t('installment.remove')}
        </Button>
      )}
      <Button kind="second" onPress={onClose}>
        {t('back')}
      </Button>
    </Sheet>
  );
}

/** Puts saved purchases in installments. */
export function NewPlan({
  card,
  purchases,
  name = '',
  onDone,
  onClose,
}: {
  card: Account;
  purchases: { id: string; date: string; total: string }[];
  name?: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useText();
  const { change } = useBook();
  const [id] = useState(newId);
  const total = sum(purchases.map((p) => BigInt(p.total)));
  const bought = purchases
    .map((p) => p.date)
    .sort()
    .at(-1)!;
  const save = async (deferral: Deferral) => {
    const plan = termsOf(deferral, total, bought, card);
    if (!plan) return;
    const records = purchases.map((p) => p.id);
    const body: NewInstallments = { id, name, accountId: card.id, records, ...plan.terms };
    const gone: PlanChange = { removed: true };
    const undo = () =>
      void change('PATCH', `/installments/${id}`, gone, { message: t('record.undone') });
    const done = { message: t('installment.saved', deferral.count), undo };
    if (await change('POST', '/installments', body, done)) onDone();
  };
  return (
    <InstallmentsSheet
      card={card}
      total={total}
      bought={bought}
      value={null}
      onDone={(deferral) => void save(deferral)}
      onClose={onClose}
    />
  );
}

/** Purchases in installments: what is left, and how to change it. */
export function PlanSheet({ plan, onClose }: { plan: InstallmentPlan; onClose: () => void }) {
  const { t, day, monthName, planName, category: nameOf } = useText();
  const { book, change, saving } = useBook();
  const [editing, setEditing] = useState(false);
  const card = book.accounts.find((a) => a.id === plan.accountId)!;
  const show = (cents: string) => money(cents, card.currency);
  const path = `/installments/${plan.id}`;
  const last = plan.next.at(-1);

  const edit = async (deferral: Deferral) => {
    const next = termsOf(deferral, BigInt(plan.total), plan.purchases.at(-1)!.date, card);
    if (!next) return;
    const { count, monthly, first, categoryId } = plan;
    const before: PlanChange = { count, monthly, first, categoryId };
    const undo = () => void change('PATCH', path, before, { message: t('record.undone') });
    if (await change('PATCH', path, next.terms, { message: t('category.saved'), undo })) onClose();
  };
  const remove = async () => {
    const again: PlanChange = { removed: false };
    const undo = () => void change('PATCH', path, again, { message: t('record.undone') });
    const gone: PlanChange = { removed: true };
    if (await change('PATCH', path, gone, { message: t('installment.removed'), undo })) onClose();
  };

  if (editing) {
    return (
      <InstallmentsSheet
        card={card}
        total={BigInt(plan.total)}
        bought={plan.purchases.at(-1)!.date}
        value={{
          count: plan.count,
          monthly: plan.monthly ? formatMinor(BigInt(plan.monthly)).replaceAll(',', '') : '',
          first: plan.first,
          categoryId: plan.categoryId,
        }}
        onDone={(deferral) => void edit(deferral)}
        onClose={() => setEditing(false)}
      />
    );
  }
  return (
    <Sheet
      title={planName(plan, book)}
      detail={`${t('installment.number', plan.done, plan.count)}, ${card.name}`}
      onClose={onClose}
    >
      <View>
        <Text look="bold">
          {last ? t('installment.left', show(plan.left)) : t('installment.finished')}
        </Text>
        {last && (
          <Text look="small">
            {plan.next.length === 1
              ? t('installment.nextOne', monthName(last.month))
              : t('installment.next', plan.next.length, monthName(last.month))}
          </Text>
        )}
        {plan.next[0] && (
          <Text look="small">
            {`${monthName(plan.next[0].month)}: ${show(plan.next[0].amount)}`}
          </Text>
        )}
        <Text look="small">
          {plan.interest === '0'
            ? t('installment.noInterest')
            : t('installment.interest', show(plan.interest))}
        </Text>
      </View>
      <View role="region" aria-label={t('installment.bought')}>
        <Text look="small">{t('installment.bought')}</Text>
        {plan.purchases.map((p) => (
          <Row
            key={p.id}
            title={p.name || nameOf(book.categories.find((c) => c.id === p.categoryId))}
            detail={day(p.date, book.today)}
            end={<Text look="number">{show(p.amount)}</Text>}
          />
        ))}
      </View>
      <Button onPress={() => setEditing(true)}>{t('installment.change')}</Button>
      <Button kind="second" disabled={saving} onPress={() => void remove()}>
        {t('installment.remove')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('close')}
      </Button>
    </Sheet>
  );
}

/** What a card still asks for in the months to come. */
export function CardPlans({ account }: { account: Account }) {
  const { t, monthName, planName } = useText();
  const { book } = useBook();
  const [open, setOpen] = useState<string | null>(null);
  const [grouping, setGrouping] = useState(false);
  const show = (cents: string | bigint) => money(cents, account.currency);
  const plans = book.installments.filter((p) => p.accountId === account.id);
  const going = plans.filter((p) => p.next.length);
  const [next] = monthsToCome(going);
  const opened = plans.find((p) => p.id === open);
  return (
    <>
      {next && (
        <View role="region" aria-label={t('installment.title')}>
          <Text look="heading">{t('installment.title')}</Text>
          <Text look="small">
            {`${t('installment.later', show(sum(going.map((p) => BigInt(p.left)))))}. ${t('installment.nextMonth', monthName(next.month), show(next.amount))}.`}
          </Text>
          {going.map((p) => (
            <Row
              key={p.id}
              title={planName(p, book)}
              detail={t('installment.number', p.done, p.count)}
              end={<Text look="number">{t('installment.left', show(p.left))}</Text>}
              onPress={() => setOpen(p.id)}
            />
          ))}
        </View>
      )}
      <View style={{ alignItems: 'flex-start' }}>
        <Button kind="plain" onPress={() => setGrouping(true)}>
          {t('installment.groupAction')}
        </Button>
      </View>
      {opened && <PlanSheet plan={opened} onClose={() => setOpen(null)} />}
      {grouping && <GroupSheet card={account} onClose={() => setGrouping(false)} />}
    </>
  );
}

/** Purchases that the bank put together, chosen from the latest ones of the card. */
function GroupSheet({ card, onClose }: { card: Account; onClose: () => void }) {
  const { t, day, recordName } = useText();
  const { book } = useBook();
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage } = useHistory(card.id);
  const [chosen, setChosen] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [ready, setReady] = useState(false);
  const list = (data?.pages ?? [])
    .flatMap((page) => page.months)
    .flatMap((m) => m.records)
    .filter(
      (r) => r.type === 'expense' && !r.plan && !r.ruleId && r.categoryId && BigInt(r.amount) > 0n,
    );
  const purchases = list.filter((r) => chosen.includes(r.id));
  if (ready) {
    return (
      <NewPlan
        card={card}
        purchases={purchases}
        name={name.trim()}
        onDone={onClose}
        onClose={() => setReady(false)}
      />
    );
  }
  return (
    <Sheet title={t('installment.groupAction')} detail={card.name} onClose={onClose}>
      <Text look="small">
        {t(list.length || !data ? 'installment.groupHint' : 'installment.groupNone')}
      </Text>
      <View>
        {list.map((r) => (
          <Check
            key={r.id}
            on={chosen.includes(r.id)}
            onPress={() =>
              setChosen(
                chosen.includes(r.id) ? chosen.filter((id) => id !== r.id) : [...chosen, r.id],
              )
            }
          >
            {`${recordName(r, book)}, ${money(r.total, card.currency)}, ${day(r.date, book.today)}`}
          </Check>
        ))}
      </View>
      {hasNextPage && (
        <Button kind="plain" disabled={isFetchingNextPage} onPress={() => void fetchNextPage()}>
          {t('records.older')}
        </Button>
      )}
      {purchases.length > 0 && (
        <>
          <Field label={t('installment.groupName')} value={name} onChangeText={setName} />
          <Text look="bold">
            {t(
              'installment.groupTotal',
              money(sum(purchases.map((p) => BigInt(p.total))), card.currency),
            )}
          </Text>
        </>
      )}
      <Button disabled={!purchases.length} onPress={() => setReady(true)}>
        {t('installment.continue')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
