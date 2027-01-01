import { newId, payOff } from '@mullu/core';
import type { Debtor, DropShares, PayShares, Share } from '@mullu/schemas';
import { useRef } from 'react';
import { useBook } from './book';
import { money, useText } from './text';

/** Records what somebody paid of what they owe, the oldest first, with Undo. */
export function usePayOwed() {
  const { t } = useText();
  const { book, change } = useBook();
  // Kept until it is saved, so trying again after a lost answer can't save it twice.
  const ids = useRef(new Map<string, string>());
  return async (
    name: string,
    shares: Share[],
    cents: bigint,
    details: { accountId: string; date?: string },
  ) => {
    const parts = payOff(
      cents,
      shares.map((s) => BigInt(s.amount)),
    );
    const payments = parts.map((amount, i) => {
      const share = shares[i]!.id;
      const record = ids.current.get(share) ?? newId();
      ids.current.set(share, record);
      return { record, share, amount: String(amount) };
    });
    const body: PayShares = { date: book.today, ...details, payments };
    const undo = () =>
      void change(
        'POST',
        '/owed/undo',
        { records: payments.map((p) => p.record) },
        { message: t('home.deleted') },
      );
    const message = t('owed.recorded', name, money(cents, book.workspace.currency));
    const saved = await change('POST', '/owed/pay', body, { message, undo });
    if (saved) ids.current.clear();
    return saved;
  };
}

/** They won't pay: what is missing stays as the user's own spending. */
export function useDropOwed() {
  const { t } = useText();
  const { change } = useBook();
  return ({ name, shares }: Debtor) => {
    const body = (dropped: boolean): DropShares => ({ shares: shares.map((s) => s.id), dropped });
    const undo = () =>
      void change('POST', '/owed/drop', body(false), { message: t('rules.undone') });
    return change('POST', '/owed/drop', body(true), { message: t('owed.dropped', name), undo });
  };
}
