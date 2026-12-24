import { useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color } from './theme.ts';

const HEIGHT = 44;
const BEAM = 9; // half the width of the beam that comes in

/**
 * The prism of the logo: one list comes in at the top and leaves split between the places, each as wide as what is left
 * to buy there. The first place is at the start, which in Hebrew is the right.
 */
export function Spectrum({ parts }: { parts: { color: string; count: number }[] }) {
  const width = Math.min(useWindowDimensions().width, 560);
  const shown = parts.length
    ? parts
    : [color.violet, color.leaf, color.orange, color.tomato].map((tint) => ({ color: tint, count: 1 }));
  const total = shown.reduce((sum, part) => sum + part.count, 0);
  let before = 0;
  return (
    <Svg width={width} height={HEIGHT} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shown.map((part, index) => {
        const from = before / total;
        const to = (before += part.count) / total;
        const top = (share: number) => width / 2 + BEAM - share * 2 * BEAM;
        const bottom = (share: number) => width - share * width;
        return (
          <Path
            key={index} fill={part.color} opacity={parts.length ? 1 : 0.35}
            d={`M${top(from)} 0 L${top(to)} 0 L${top(to)} 6 L${bottom(to)} ${HEIGHT - 8} V${HEIGHT} H${bottom(from)} V${HEIGHT - 8} L${top(from)} 6 Z`}
          />
        );
      })}
    </Svg>
  );
}
