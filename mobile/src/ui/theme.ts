// From the logo: a violet prism that splits one beam into the colours of the market, on cream.
export const color = {
  cream: '#FFF8EA',
  card: '#FFFFFF',
  ink: '#2A2150',
  muted: '#6B638A',
  line: '#EFE3CB',
  violet: '#5A48D6',
  violetPale: '#ECE8FF',
  leaf: '#3C9150',
  orange: '#F2902B',
  tomato: '#DF432E',
  danger: '#C93620', // the tomato, dark enough to read
};

export const font = {
  title: 'Fredoka_600SemiBold',
  label: 'Fredoka_500Medium',
  text: 'Assistant_600SemiBold',
};

/** The second stop of a split, beside the violet of the first. */
export const SECOND = '#1D6FB8';

/** An amount that no receipt says, beside the violet of one that does. */
export const ESTIMATE = '#A093EC';

// The logo's orange is too light for a ring on white.
const SHOP_COLORS = [color.leaf, '#D9730F', color.tomato, '#1F8F9C', '#B8478F'];

/** A place keeps one colour across the whole screen. The supermarket is the prism itself. */
export function placeColor(place: string | null, shops: string[]): string {
  if (place === null) return color.violet;
  return SHOP_COLORS[Math.max(0, shops.indexOf(place)) % SHOP_COLORS.length]!;
}
