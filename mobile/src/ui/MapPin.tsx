import { StyleSheet, Text, View } from 'react-native';
import type { Point } from '../nearby/places.ts';
import { Basket } from './Basket.tsx';
import type { Goods } from './Basket.tsx';
import { color, font } from './theme.ts';

export type Pin = {
  id: string; at: Point;
  /** What a screen reader says. */
  name: string; price: string; tint: string;
  chosen: boolean; faded: boolean;
  /** Drawn over the price of a chosen one. */
  basket: { there: Goods[]; missing: Goods[] };
};

export type MapProps = {
  pins: Pin[];
  /** Where the person is. */
  here: Point | null;
  /** A line through these. */
  route: Point[];
  onPick: (id: string) => void;
};

/** The price of a branch at its place on the map. */
export function PinFace({ price, tint, chosen, faded, basket }: Pin) {
  return (
    <View style={[styles.pin, faded && { opacity: 0.35 }]}>
      {chosen && <Basket {...basket} size={58} tint={tint} inside={color.card} />}
      <View style={[styles.label, { borderColor: tint }, chosen && { backgroundColor: tint }]}>
        <Text style={[styles.price, chosen && { color: color.card }]}>{price}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pin: { alignItems: 'center' },
  label: { borderWidth: 2, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 2, backgroundColor: color.card },
  price: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.ink, writingDirection: 'rtl' },
});
