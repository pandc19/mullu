import { newId } from '@mullu/core';
import type { LedgerRecord, Repeat } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useColorScheme, View } from 'react-native';
import { useBook } from '../lib/book';
import { useRuleChange } from '../lib/rules';
import { money, useText } from '../lib/text';
import { Button, Row, Sheet, Text } from './kit';
import { RecordBadge } from './badge';
import { Bead } from './marks';
import { RepeatChips } from './repeat';
import { brand, useColors } from './theme';

/** The second line of a record: its category, its accounts and, unless it is above, its day. */
export function useDetail() {
  const { category, day } = useText();
  const { book } = useBook();
  const account = (id: string | null) => book.accounts.find((a) => a.id === id)?.name;
  return (r: LedgerRecord, withDay = true) =>
    [
      r.name && r.type !== 'transfer'
        ? category(book.categories.find((x) => x.id === r.categoryId))
        : '',
      r.toAccountId
        ? `${account(r.accountId)} → ${account(r.toAccountId)}`
        : // In the list of one account, its name is already the title.
          r.change === undefined && account(r.accountId),
      withDay ? day(r.date, book.today) : '',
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

/** Not refunds, corrections, transfers with a fee, or records without an account. */
const repeatable = (r: LedgerRecord) =>
  r.type !== 'adjustment' &&
  r.accountId !== null &&
  BigInt(r.amount) > 0n &&
  !(r.type === 'transfer' && r.categoryId);

/** Records that open when tapped. With `byDay`, each day has its own heading. */
export function Records({ records, byDay }: { records: LedgerRecord[]; byDay?: boolean }) {
  const c = useColors();
  const { t, day, recordName } = useText();
  const { book, change } = useBook();
  const detail = useDetail();
  const restore = useRestore();
  const router = useRouter();
  const send = useRuleChange();
  const [open, setOpen] = useState<LedgerRecord | null>(null);
  const currency = book.workspace.currency;

  const account = (id: string | null) => book.accounts.find((a) => a.id === id);
  // In the list of one account, the amount is what changed there, a transfer's fee included.
  const entered = (r: LedgerRecord) =>
    r.change === undefined ? r.type === 'income' : BigInt(r.change) > 0n;
  const shown = (r: LedgerRecord) => {
    const cents = BigInt(r.change ?? r.amount);
    return r.change !== undefined && cents < 0n ? -cents : cents;
  };

  const makeRepeat = async (r: LedgerRecord, repeat: Repeat) => {
    const name = recordName(r, book);
    const id = newId();
    const body = { id, repeat, auto: true, name };
    const message = t('repeat.saved', name, t(`repeat.${repeat}`).toLowerCase());
    if (await send(id, 'POST', `/records/${r.id}/repeat`, body, message)) setOpen(null);
  };

  const remove = async (id: string) => {
    setOpen(null);
    await change('POST', `/records/${id}/delete`, undefined, {
      message: t('home.deleted'),
      undo: () => restore(id),
    });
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
      {open && (
        <Sheet
          title={`${recordName(open, book)}, ${money(open.amount, currency)}`}
          detail={detail(open)}
          onClose={() => setOpen(null)}
        >
          {repeatable(open) && (
            <>
              <Text look="bold">{t('repeat.ask')}</Text>
              <RepeatChips
                value={null}
                onPick={(repeat) => repeat && void makeRepeat(open, repeat)}
              />
            </>
          )}
          <Button kind="second" onPress={() => void remove(open.id)}>
            {t('delete')}
          </Button>
          <Button kind="second" onPress={() => setOpen(null)}>
            {t('close')}
          </Button>
        </Sheet>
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
