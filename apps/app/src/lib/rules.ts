import type { Repeat, RuleDetail } from '@mullu/schemas';
import { addDays, addMonths, newId } from '@mullu/core';
import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { call } from './api';
import { useBook } from './book';
import { useText } from './text';

export const useRule = (id: string) =>
  useQuery({ queryKey: ['rule', id], queryFn: () => call<RuleDetail>('GET', `/rules/${id}`) });

/** The date after `date`, to show while a payment is being set up. The server decides later ones. */
export function following(date: string, repeat: Repeat): string {
  const [unit, every] = repeat.split(':');
  const n = Number(every);
  return unit === 'week' ? addDays(date, 7 * n) : addMonths(date, unit === 'year' ? 12 * n : n);
}

/** Sends a change to a recurring payment. Every one of them can be undone. */
export function useRuleChange() {
  const { change } = useBook();
  const { t } = useText();
  // The same ID until it is saved, so trying again after a lost answer changes nothing twice.
  const next = useRef(newId());
  return async (
    ruleId: string,
    method: 'POST' | 'PATCH',
    path: string,
    body: object,
    message: string,
  ) => {
    const id = next.current;
    const undo = () =>
      void change('POST', `/rules/${ruleId}/undo`, { change: id }, { message: t('rules.undone') });
    const saved = await change(method, path, { ...body, change: id }, { message, undo });
    if (saved) next.current = newId();
    return saved;
  };
}
