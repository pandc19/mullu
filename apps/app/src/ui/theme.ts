import { useColorScheme, useWindowDimensions } from 'react-native';

/* Colours and why each exists: docs/brand.md. */
export const brand = { coral: '#F2502F', plum: '#3B0F3A', rose: '#FFB9A8', white: '#FFFFFF' };
const light = {
  background: '#FFFFFF',
  text: '#3B0F3A',
  quiet: '#7A5578',
  fill: '#FFF1ED',
  line: '#F3DAD4',
  action: '#C9341A',
  onAction: '#FFFFFF',
  income: '#0B7472',
  // Bars. Checked for colour-blind readers against each background: docs/brand.md.
  spentBar: '#F2502F',
  incomeBar: '#00918A',
};
const dark: typeof light = {
  background: '#220A23',
  text: '#FFF1ED',
  quiet: '#C9A9C6',
  fill: '#371638',
  line: '#4D274E',
  action: '#FF8268',
  onAction: '#220A23',
  income: '#5FD0C5',
  spentBar: '#E0543A',
  incomeBar: '#1F9C92',
};
export const useColors = () => (useColorScheme() === 'dark' ? dark : light);

/** Small phones, where every key and Save must still fit. */
export const useCompact = () => {
  const { height } = useWindowDimensions();
  return height < 660 ? 2 : height < 730 ? 1 : 0;
};

export const fonts = {
  number: 'Gabarito_600SemiBold',
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  bold: 'Figtree_600SemiBold',
};
/** On a computer the app keeps the width of a phone. */
export const WIDTH = 480;
