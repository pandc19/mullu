import { en } from './en.ts';
import { es } from './es.ts';

export type TextKey = keyof typeof en;
/** A language that lacks a text, or has one too many, does not compile. */
export type Texts = Record<TextKey, string>;

const languages = { en, es } satisfies Record<string, Texts>;
export type Language = keyof typeof languages;
export const languageNames: Record<Language, string> = { en: 'English', es: 'Español' };

/** "es-EC" is Spanish. Anything we don't have is English. */
export const languageFrom = (tag: string | undefined): Language =>
  tag?.toLowerCase().startsWith('es') ? 'es' : 'en';

/** Gives the text, with {0}, {1}… replaced by `values`. */
export function translate(
  language: Language,
  key: TextKey,
  ...values: (string | number)[]
): string {
  return languages[language][key].replace(/\{(\d)\}/g, (_, i: string) => String(values[Number(i)]));
}

export const isTextKey = (key: string): key is TextKey => key in en;
