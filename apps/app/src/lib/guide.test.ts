import { guideEn } from '../../../../packages/i18n/src/guide.en';
import { expect, it } from 'vitest';
import type { Group } from './guide';
import { guide, topicsOf } from './guide';

it('lists every answer of the guide once', () => {
  const written = Object.keys(guideEn).flatMap((key) => /^guide\.(\w+)\.a$/.exec(key)?.[1] ?? []);
  const listed = (Object.keys(guide) as Group[]).flatMap(topicsOf);
  expect(listed.toSorted()).toEqual(written.toSorted());
});
