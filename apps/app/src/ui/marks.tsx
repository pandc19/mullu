import Svg, { Path } from 'react-native-svg';

/* design/brand/. The m says who we are; the bead says how things are (docs/brand.md). */

export const Mark = ({ size, arch, ribs }: { size: number; arch: string; ribs: string }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100" fill="none" aria-label="Mullu" role="img">
    <Path
      d="M12 80V44a19 19 0 0 1 38 0v36M50 44a19 19 0 0 1 38 0v36"
      stroke={arch}
      strokeWidth={10}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path d="M31 80V60M69 80V46" stroke={ribs} strokeWidth={10} strokeLinecap="round" />
  </Svg>
);

export const Bead = ({ size, top, bottom }: { size: number; top: string; bottom: string }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
    <Path
      d="M20 47a30 30 0 0 1 60 0a4 4 0 0 1-4 4H64a4 4 0 0 1-4-4a10 10 0 0 0-20 0a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4Z"
      fill={top}
    />
    <Path
      d="M22 58H36a4 4 0 0 1 4 3a10 10 0 0 0 20 0a4 4 0 0 1 4-3H78a4 4 0 0 1 2 4a30 30 0 0 1-60 0a4 4 0 0 1 2-4Z"
      fill={bottom}
    />
  </Svg>
);
