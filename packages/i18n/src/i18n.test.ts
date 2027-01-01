import { expect, it } from 'vitest';
import { en } from './en.ts';
import { es } from './es.ts';
import { guideEn } from './guide.en.ts';
import { guideEs } from './guide.es.ts';
import { isTextKey, languageFrom, translate } from './index.ts';

const slots = (text: string) => (text.match(/\{\d\}/g) ?? []).sort();

it('uses the same blanks in every language', () => {
  for (const [key, text] of Object.entries(en)) {
    expect([key, slots(es[key as keyof typeof en])]).toEqual([key, slots(text)]);
  }
});

it('names only texts of the app in the guide, the same ones in every language', () => {
  const named = (text: string) => [...text.matchAll(/<([^<>]+)>/g)].map((m) => m[1]!).sort();
  for (const [key, text] of Object.entries(guideEn)) {
    expect([key, named(guideEs[key as keyof typeof guideEn])]).toEqual([key, named(text)]);
    for (const name of named(text)) {
      expect([key, name, isTextKey(name)]).toEqual([key, name, true]);
      // A blank has no value there.
      expect([name, slots(en[name as keyof typeof en])]).toEqual([name, []]);
    }
  }
});

it('fills blanks and follows the phone', () => {
  expect(translate('es', 'add.savedIn', '$6.50', '3.2')).toBe('Guardado: $6.50 en 3.2 s');
  expect(['es-EC', 'ES', 'en-US', 'fr', undefined].map(languageFrom)).toEqual([
    'es',
    'es',
    'en',
    'en',
    'en',
  ]);
});
