import { expect, it } from 'vitest';
import { en } from './en.ts';
import { es } from './es.ts';
import { languageFrom, translate } from './index.ts';

const slots = (text: string) => (text.match(/\{\d\}/g) ?? []).sort();

it('uses the same blanks in every language', () => {
  for (const [key, text] of Object.entries(en)) {
    expect([key, slots(es[key as keyof typeof en])]).toEqual([key, slots(text)]);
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
