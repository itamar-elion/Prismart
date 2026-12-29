import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { goodOf, sample, spots } from './goods.ts';
import type { Good, Spot } from './goods.ts';
import { color } from './theme.ts';

export type Goods = { name: string; category: string };

type Props = {
  there: Goods[];
  /** Drawn as outlines at the top. */
  missing?: Goods[];
  size: number; tint?: string; inside?: string;
  /** The things fall in when it appears. */
  drop?: boolean;
};

const BODY = 'M8 50H92L82 92Q81 96 77 96H23Q19 96 18 92Z';
const DROP_MS = 420;
const STAGGER_MS = 35;
const FALL = 46;

/** A shopping basket with what is in it. A picture only: whoever shows it says the same in words. */
export function Basket({ there, missing = NONE, size, tint = color.violet, inside = '#F6F4FF', drop = false }: Props) {
  const key = JSON.stringify([there, missing]);
  const things = useMemo(() => {
    const shown = sample(there, missing);
    const places = spots(shown.there.length + shown.missing.length);
    return [...shown.there.map((one) => ({ good: goodOf(one), gone: false })), ...shown.missing.map((one) => ({ good: goodOf(one), gone: true }))]
      .map((thing, index) => ({ ...thing, spot: places[index]! }));
    // `key` stands for the lists, which are new objects every time.
  }, [key]);
  const back = (
    <>
      <Path d="M17 50C17 0 83 0 83 50" fill="none" stroke={tint} strokeWidth={4.5} strokeLinecap="round" />
      <Path d={BODY} fill={inside} />
    </>
  );
  const front = (
    <>
      <Path d={`${BODY}M12 66H88M15 80H85`} fill="none" stroke={tint} strokeWidth={3} strokeLinejoin="round" />
      <Rect x={4} y={47} width={92} height={7} rx={3.5} fill={tint} />
    </>
  );
  return (
    <View style={{ width: size, height: size, direction: 'ltr' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {drop ? (
        <>
          <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>{back}</Svg>
          {things.map((thing, index) => <Falling key={index} {...thing} index={index} scale={size / 100} />)}
          <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>{front}</Svg>
        </>
      ) : (
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {back}
          {things.map(({ good, gone, spot }, index) => (
            <G key={index} transform={`translate(${spot.x} ${spot.y}) scale(${spot.size / 24})`}><Shapes good={good} gone={gone} /></G>
          ))}
          {front}
        </Svg>
      )}
    </View>
  );
}

const NONE: Goods[] = [];

function Shapes({ good, gone }: { good: Good; gone: boolean }) {
  if (gone) return <Path d={good.body} fill="none" stroke={color.danger} strokeWidth={1.8} strokeDasharray="3 2.4" />;
  return (
    <>
      <Path d={good.body} fill={good.tint} />
      <Path d={good.detail} fill={good.detailTint} />
    </>
  );
}

function Falling({ good, gone, spot, index, scale }: { good: Good; gone: boolean; spot: Spot; index: number; scale: number }) {
  const fall = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => true).then((still) => {
      if (!current) return;
      if (still) fall.setValue(1);
      else Animated.timing(fall, { toValue: 1, duration: DROP_MS, delay: index * STAGGER_MS, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start();
    });
    return () => { current = false; fall.stopAnimation(); };
  }, [fall, index]);
  const side = spot.size * scale;
  return (
    <Animated.View
      style={{
        position: 'absolute', left: spot.x * scale, top: spot.y * scale,
        opacity: fall.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
        transform: [{ translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [-FALL, 0] }) }],
      }}
    >
      <Svg width={side} height={side} viewBox="0 0 24 24"><Shapes good={good} gone={gone} /></Svg>
    </Animated.View>
  );
}

/** One thing by itself, beside its name in a list. */
export function Thing({ size = 26, faded = false, ...item }: Goods & { size?: number; faded?: boolean }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" opacity={faded ? 0.35 : 1} accessibilityElementsHidden importantForAccessibility="no"><Shapes good={goodOf(item)} gone={false} /></Svg>;
}
