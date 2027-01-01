/*
 * Common services, shown as their initial on their colour. The tile is Mullu's own drawing: no
 * logos, because they are trademarks. Any record whose name starts with one of these gets it.
 */

export interface Brand {
  name: string;
  color: string;
  /** What the tile shows, when the first letter is not enough. */
  short?: string;
  /** Dark text, for light colours. */
  dark?: boolean;
  /** The starter category it usually belongs to. */
  category: 'subscriptions' | 'software' | 'servers';
}

const subscription = (name: string, color: string, more: Partial<Brand> = {}): Brand => ({
  name,
  color,
  category: 'subscriptions',
  ...more,
});

export const brands: Brand[] = [
  subscription('Netflix', '#C11119'),
  subscription('Spotify', '#1ED760', { dark: true }),
  subscription('YouTube Premium', '#D90000', { short: 'Y' }),
  subscription('Disney+', '#0E3B9C'),
  subscription('Prime Video', '#0578B0', { short: 'P' }),
  subscription('HBO Max', '#4B1FB8', { short: 'H' }),
  subscription('Apple One', '#4A4A4F', { short: 'A1' }),
  subscription('Apple TV', '#1C1C1E', { short: 'tv' }),
  subscription('Apple Music', '#D6213E', { short: 'A' }),
  subscription('iCloud', '#1470C4', { short: 'iC' }),
  subscription('Google One', '#1A67D2', { short: 'G' }),
  subscription('Paramount+', '#0057D9', { short: 'P+' }),
  subscription('Crunchyroll', '#F47521', { dark: true }),
  subscription('Amazon Prime', '#146EB4', { short: 'a' }),
  subscription('PlayStation Plus', '#00439C', { short: 'PS' }),
  subscription('Xbox Game Pass', '#107C10', { short: 'X' }),
  subscription('Nintendo Switch Online', '#CC0011', { short: 'N' }),
  subscription('Duolingo', '#58CC02', { dark: true }),
  { name: 'ChatGPT', color: '#0B7A61', short: 'AI', category: 'software' },
  { name: 'Claude', color: '#B4532F', category: 'software' },
  { name: 'Microsoft 365', color: '#B7341B', short: 'M', category: 'software' },
  { name: 'Adobe', color: '#C80A00', category: 'software' },
  { name: 'Canva', color: '#6A2BD9', category: 'software' },
  { name: 'GitHub', color: '#24292F', category: 'software' },
  { name: 'DigitalOcean', color: '#0069FF', short: 'DO', category: 'servers' },
];

/** The service a record is for, by how its name starts: "Netflix family" is Netflix. */
export function brandOf(name: string): Brand | undefined {
  const text = name.trim().toLowerCase();
  return brands.find((brand) => {
    const start = brand.name.toLowerCase();
    // Whole words only: "Canvas shoes" is not Canva.
    return text.startsWith(start) && !/^[\p{L}\p{N}]/u.test(text.slice(start.length));
  });
}
