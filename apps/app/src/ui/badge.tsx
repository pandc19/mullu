import type { Account, AccountColor, AccountIcon, AccountKind } from '@mullu/schemas';
import { Image, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Brand } from '../lib/brands';
import { brandOf } from '../lib/brands';
import { Text } from './kit';
import { brand, fonts } from './theme';

/** Drawn on a 24 by 24 grid. */
const paths: Record<AccountIcon, string> = {
  bank: 'M3 10 12 4l9 6ZM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',
  card: 'M2 6h20v13H2ZM2 10.500h20M6 15h4',
  cash: 'M2 6h20v12H2ZM12 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5M5.500 9.500v.01M18.500 14.500v.01',
  wallet: 'M17 7V4H5a2 2 0 0 0 0 4h15v12H5a2 2 0 0 1-2-2V6M16 14h.01',
  safe: 'M4 4h16v14H4ZM7 18v2M17 18v2M12 8a3 3 0 1 0 0 6a3 3 0 0 0 0-6M12 11h.01',
  chart: 'M4 4v16h16M8 15l3-4 3 2 5-6',
  calendar: 'M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4',
  house: 'M3 11l9-7 9 7M5 9.500V20h14V9.500M10 20v-6h4v6',
  car: 'M3 17v-5l3-6h12l3 6v5ZM3 12h18M7 17v2M17 17v2',
  travel: 'M3 11 21 4l-6 17-4-7ZM11 14l4-4',
  gift: 'M4 11h16v9H4ZM3 7h18v4H3ZM12 7v13M12 7C10 2 5 4 8 7M12 7c2-5 7-3 4 0',
  heart:
    'M12 20C6 16 3 12.500 3 9a4.500 4.500 0 0 1 9-1.500A4.500 4.500 0 0 1 21 9c0 3.500-3 7-9 11Z',
  study: 'M2 9l10-5 10 5-10 5ZM6 11v5c4 3 8 3 12 0v-5M22 9v6',
  work: 'M3 8h18v12H3ZM9 8V5h6v3M3 13h18',
  phone: 'M7 2h10v20H7ZM11 18h2',
  star: 'M12 3l2.700 5.800 6.300.800-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.800Z',
};
/** White reads well on all of them (at least 4.5 to 1), in light and dark. */
export const badgeColors: Record<AccountColor, string> = {
  coral: '#C9341A',
  pink: '#B0296B',
  violet: '#7D4AA8',
  blue: '#2563A8',
  sea: '#0B7472',
  green: '#39752A',
  gold: '#8F6200',
  grey: '#665E6E',
};
/** Until the user chooses, the kind of account decides. */
const byKind: Record<AccountKind, [AccountIcon, AccountColor]> = {
  bank: ['bank', 'blue'],
  savings: ['safe', 'green'],
  cash: ['cash', 'gold'],
  card: ['card', 'coral'],
  investment: ['chart', 'sea'],
  loan: ['calendar', 'grey'],
};

export type Look = Pick<Account, 'icon' | 'color'> & {
  kind: AccountKind;
  /** Where the picture is, or null to show the icon. */
  picture: string | null;
};
export const lookOf = (a: Account): Look => ({
  kind: a.kind,
  icon: a.icon,
  color: a.color,
  picture: a.image && `/api/images/${a.image}`,
});
export const drawnLook = ({ kind, icon, color }: Look) => ({
  icon: icon ?? byKind[kind][0],
  color: color ?? byKind[kind][1],
});

/** The picture or icon of an account. Its name is always beside it, so it is only decoration. */
export function Badge({ look, size = 36 }: { look: Look; size?: number }) {
  const { icon, color } = drawnLook(look);
  const frame = { width: size, height: size, borderRadius: size * 0.28 };
  if (look.picture) {
    return (
      <View aria-hidden style={[frame, { backgroundColor: brand.white, overflow: 'hidden' }]}>
        <Image source={{ uri: look.picture }} style={{ width: size, height: size }} />
      </View>
    );
  }
  return (
    <View
      aria-hidden
      style={[
        frame,
        { backgroundColor: badgeColors[color], alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none">
        <Path
          d={paths[icon]}
          stroke={brand.white}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

/** A well-known service, as its initial on its colour. Its name is always beside it. */
export function BrandTile({ brand: b, size = 36 }: { brand: Brand; size?: number }) {
  const short = b.short ?? b.name[0]!;
  return (
    <View
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: b.color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontFamily: fonts.number,
          fontSize: size * (short.length > 1 ? 0.42 : 0.56),
          color: b.dark ? '#220A23' : brand.white,
        }}
      >
        {short}
      </Text>
    </View>
  );
}

/**
 * For a record: the service it pays or its account. The corner has the account that pays the
 * service, or the one that receives when money moved.
 */
export function RecordBadge({
  name = '',
  from,
  to,
}: {
  name?: string;
  from?: Account | undefined;
  to?: Account | undefined;
}) {
  const service = to ? undefined : brandOf(name);
  const corner = service ? from : to;
  if (!from && !service) return null;
  return (
    <View style={corner && { width: 36, height: 36 }}>
      {service ? (
        <BrandTile brand={service} size={corner ? 28 : 36} />
      ) : (
        <Badge look={lookOf(from!)} size={corner ? 28 : 36} />
      )}
      {corner && (
        <View style={{ position: 'absolute', right: 0, bottom: 0 }}>
          <Badge look={lookOf(corner)} size={18} />
        </View>
      )}
    </View>
  );
}
