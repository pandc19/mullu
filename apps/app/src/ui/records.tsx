import { chargesOn } from '@mullu/core';
import type { LedgerRecord, PaysBack } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useColorScheme, View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Row, Text } from './kit';
import { PlanSheet } from './installments';
import { RecordBadge } from './badge';
import { Bead } from './marks';
import { usePaidBack } from './paid-back';
import { RecordSheet } from './record';
import { brand, useColors } from './theme';

/** The second line of a record: its category, its accounts and, unless it is above, its day. */
export function useDetail() {
  const { t, category, day } = useText();
  const { book } = useBook();
  const paidBack = usePaidBack();
  const nameOf = (e: PaysBack) =>
    e.name || category(book.categories.find((c) => c.id === e.categoryId));
  const account = (id: string | null) => book.accounts.find((a) => a.id === id)?.name;
  return (r: LedgerRecord, withDay = true) =>
    [
      // In the list of its card, an installment is the interest that was added.
      r.plan?.number &&
        t(
          r.change === undefined ? 'installment.number' : 'installment.interestOf',
          r.plan.number,
          r.plan.count,
        ),
      r.name && r.type !== 'transfer'
        ? category(book.categories.find((x) => x.id === r.categoryId))
        : '',
      r.toAccountId
        ? `${account(r.accountId)} → ${account(r.toAccountId)}`
        : // In the list of one account, its name is already the title.
          r.change === undefined && account(r.accountId),
      withDay ? day(r.date, book.today) : '',
      r.plan && !r.plan.number && t('installment.in', r.plan.count),
      r.paysBack && t('back.for', nameOf(r.paysBack)),
      r.total !== r.amount &&
        t(
          r.type === 'income' ? 'charge.less' : 'charge.includes',
          money(chargesOn(BigInt(r.amount), r.charges), book.workspace.currency),
        ),
      r.fee && t('charge.includes', money(r.fee, book.workspace.currency)),
      paidBack(r.total, r.paidBack),
      r.owed.length > 0 &&
        t(
          'owed.still',
          money(
            r.owed.reduce((sum, s) => sum + BigInt(s.amount), 0n),
            book.workspace.currency,
          ),
        ),
    ]
      .filter(Boolean)
      .join(', ');
}

export function useRestore() {
  const { t } = useText();
  const { change } = useBook();
  return (id: string) =>
    void change('POST', `/records/${id}/restore`, undefined, { message: t('home.restored') });
}

/** Records that open when tapped. With `byDay`, each day has its own heading. */
export function Records({ records, byDay }: { records: LedgerRecord[]; byDay?: boolean }) {
  const c = useColors();
  const { day, recordName } = useText();
  const { book } = useBook();
  const detail = useDetail();
  const router = useRouter();
  const [open, setOpen] = useState<LedgerRecord | null>(null);
  const currency = book.workspace.currency;
  const plan =
    open?.type === 'installment' && book.installments.find((p) => p.id === open.plan?.id);

  const account = (id: string | null) => book.accounts.find((a) => a.id === id);
  // In the list of one account, the amount is what changed there, a transfer's fee included.
  const entered = (r: LedgerRecord) =>
    r.change === undefined ? r.type === 'income' : BigInt(r.change) > 0n;
  const shown = (r: LedgerRecord) => {
    const cents = BigInt(r.change ?? r.total);
    return r.change !== undefined && cents < 0n ? -cents : cents;
  };

  return (
    <>
      {records.map((r, i) => (
        <View key={r.id}>
          {byDay && r.date !== records[i - 1]?.date && (
            <Text look="quiet" role="heading" style={{ marginTop: 18 }}>
              {day(r.date, book.today)}
            </Text>
          )}
          <Row
            title={recordName(r, book)}
            detail={detail(r, !byDay)}
            recurring={r.ruleId !== null}
            start={
              // In the list of one account they would all be the same.
              r.change === undefined && (
                <RecordBadge
                  name={r.name}
                  from={account(r.accountId)}
                  to={account(r.toAccountId)}
                />
              )
            }
            end={
              <Text look="number" style={r.type === 'income' ? { color: c.income } : undefined}>
                {entered(r) ? '+' : ''}
                {money(shown(r), currency)}
              </Text>
            }
            onPress={() => (r.ruleId ? router.navigate(`/recurring/${r.ruleId}`) : setOpen(r))}
          />
        </View>
      ))}
      {plan && <PlanSheet plan={plan} onClose={() => setOpen(null)} />}
      {open && open.type !== 'installment' && (
        <RecordSheet record={open} detail={detail(open)} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

export function Empty({ children }: { children: string }) {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingVertical: 32 }}>
      <Bead size={72} top={brand.coral} bottom={dark ? brand.rose : brand.plum} />
      <Text look="small" style={{ textAlign: 'center' }}>
        {children}
      </Text>
    </View>
  );
}
