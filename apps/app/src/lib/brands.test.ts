import { expect, it } from 'vitest';
import { brandOf, brands } from './brands';

it('finds the service by how the name starts, in whole words', () => {
  expect(brandOf(' netflix family')?.name).toBe('Netflix');
  expect(brandOf('Disney+')?.name).toBe('Disney+');
  expect(brandOf('apple one family')?.name).toBe('Apple One');
  expect(brandOf('Canvas shoes')).toBeUndefined();
  expect(brandOf('')).toBeUndefined();
});

it('keeps every tile readable', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  for (const { name, color, dark } of brands) {
    const [a, b] = [light(color), light(dark ? '#220A23' : '#FFFFFF')].sort((x, y) => y - x);
    expect([name, (a! + 0.05) / (b! + 0.05) >= 4.5]).toEqual([name, true]);
  }
});
