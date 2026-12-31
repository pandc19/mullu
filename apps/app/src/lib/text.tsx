import type { Language, TextKey } from '@mullu/i18n';
import { isTextKey, languageFrom, translate } from '@mullu/i18n';
import type { Book, Category, LedgerRecord } from '@mullu/schemas';
import { formatMinor } from '@mullu/core';
import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { recall, remember } from './storage';

const phoneLanguage = () =>
  languageFrom(
    typeof navigator !== 'undefined' && navigator.language
      ? navigator.language
      : Intl.DateTimeFormat().resolvedOptions().locale,
  );

function build(language: Language) {
  const t = (key: TextKey, ...values: (string | number)[]) => translate(language, key, ...values);
  /** Starter categories follow the language until the user renames them. */
  const category = (c: Pick<Category, 'name' | 'starterKey'> | undefined) => {
    const key = `starter.${c?.starterKey}`;
    return isTextKey(key) ? t(key) : (c?.name ?? '');
  };
  return {
    language,
    t,
    category,
    day: (date: string, today: string) => {
      return new Date(`${date}T12:00:00`).toLocaleDateString(language, {
        day: 'numeric',
        month: 'short',
        ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
      });
    },
    /** "March 2027", or "M". */
    monthName: (month: string, style: 'long' | 'narrow' = 'long') =>
      new Date(`${month}-01T12:00:00`).toLocaleDateString(language, {
        month: style,
        ...(style === 'long' ? { year: 'numeric' } : {}),
      }),
    recordName: (record: LedgerRecord, book: Book) => {
      if (record.name) return record.name;
      if (record.type === 'transfer' || record.type === 'adjustment') return t(record.type);
      return category(book.categories.find((c) => c.id === record.categoryId));
    },
  };
}

/** The number format belongs to the budget, so it does not change with the language. */
export function money(cents: string | bigint, currency = 'USD') {
  const amount = BigInt(cents);
  const symbol = currency === 'USD' ? '$' : `${currency} `;
  return `${amount < 0n ? '-' : ''}${symbol}${formatMinor(amount < 0n ? -amount : amount)}`;
}

type TextValue = ReturnType<typeof build> & {
  /** Null when it follows the phone. */
  choice: Language | null;
  choose: (language: Language | null) => void;
};
const Context = createContext<TextValue | null>(null);

export function TextProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<Language | null>(() => {
    const saved = recall('language');
    return saved ? languageFrom(saved) : null;
  });
  const language = choice ?? phoneLanguage();
  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.lang = language;
  }, [language]);
  const value = useMemo(
    () => ({
      ...build(language),
      choice,
      choose: (next: Language | null) => {
        remember('language', next);
        setChoice(next);
      },
    }),
    [language, choice],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useText() {
  const value = useContext(Context);
  if (!value) throw new Error('TextProvider is missing');
  return value;
}
