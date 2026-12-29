import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Point } from '../nearby/places.ts';
import type { ShopBasket } from '../shop/compare.ts';
import { farText, metersTo, pointOf } from '../shop/near.ts';
import { about, lacking, shopName } from '../shop/text.ts';
import { Button, Txt } from './basics.tsx';
import { Basket } from './Basket.tsx';
import BranchMap from './BranchMap';
import { ALMOST, FULL } from './ShopDetail.tsx';
import { color, font, SECOND } from './theme.ts';
import type { Contents } from './whereParts.tsx';

/** More prices than this cover each other. */
const MOST_PINS = 25;

export type Pair = { stops: [Stop, Stop]; total: number; text: string };
/** What is bought at one of the two. */
type Stop = { id: string; total: number; contents: Contents };

type Props = {
  /** In the order of the list. */
  baskets: ShopBasket[]; contentsOf: (basket: ShopBasket) => Contents; here: Point | null;
  chosen: string | null; onChoose: (id: string) => void; onOpen: (id: string) => void;
  /** The two shops of a split. null: there is none. */
  pair: Pair | null;
  /** The line between the two is shown. */
  route: boolean; onRoute: (on: boolean) => void; onSplit: () => void;
};

/** The baskets where the shops are, with one of them, or the two of a split, below. */
export function CompareMap({ baskets, contentsOf, here, chosen, onChoose, onOpen, pair, route, onRoute, onSplit }: Props) {
  const insets = useSafeAreaInsets();
  const placed = baskets.flatMap((basket) => { const at = pointOf(basket.shop); return at ? [{ basket, at }] : []; });
  const stops = pair ? pair.stops.map(({ id }) => id) : [];
  const current = placed.find(({ basket }) => basket.shop.id === chosen) ?? placed[0];
  const shown = placed.filter(({ basket: { shop } }, index) => index < MOST_PINS || shop.id === current?.basket.shop.id || stops.includes(shop.id));
  const stopPoints = stops.flatMap((id) => pointOf({ id }) ?? []);
  const routed = route && pair !== null && stopPoints.length === 2;
  const pins = shown.map(({ basket, at }) => {
    const { shop, total, full, missing } = basket;
    const state = full ? 'סל מלא' : lacking(missing.length);
    // On the way between the two, each has only its own part of the basket.
    const stop = routed ? pair.stops.find(({ id }) => id === shop.id) : undefined;
    if (stop) {
      return {
        id: shop.id, at, name: `${shopName(shop)}, ${about(stop.total)}`, price: about(stop.total), basket: stop.contents,
        tint: stop === pair!.stops[1] ? SECOND : color.violet, chosen: true, faded: false,
      };
    }
    return {
      id: shop.id, at, name: `${shopName(shop)}, ${about(total)}, ${state}`, price: about(total), basket: contentsOf(basket),
      tint: full ? color.violet : ALMOST, chosen: !routed && shop.id === current?.basket.shop.id, faded: routed,
    };
  });
  const left = baskets.length - shown.length;

  return (
    <View style={styles.map}>
      <BranchMap pins={pins} here={here} route={routed ? stopPoints : []} onPick={(id) => { onRoute(false); onChoose(id); }} />
      <View style={styles.notes} pointerEvents="none">
        {left > 0 && <Txt style={styles.note}>{`${left} חנויות נוספות מופיעות רק ברשימה`}</Txt>}
        <Txt style={styles.credit}>מיקומים: © OpenStreetMap contributors</Txt>
      </View>
      <View style={[styles.below, { bottom: insets.bottom + 12 }]} pointerEvents="box-none">
        {pair && stopPoints.length === 2 && !routed && (
          <Pressable accessibilityRole="button" onPress={() => onRoute(true)} style={styles.pill}><Txt style={styles.pillText}>{pair.text}</Txt></Pressable>
        )}
        {routed ? (
          <View style={styles.card}>
            <View style={styles.row}>
              <Txt style={[styles.name, styles.what]}>שני סלים</Txt>
              <Txt style={styles.total}>{about(pair!.total)}</Txt>
            </View>
            <Txt style={styles.hint}>{`ביניהן ${farText(metersTo(stopPoints[0]!, { id: pair!.stops[1].id })!)} בקו אוויר`}</Txt>
            <View style={styles.buttons}>
              <Button label="מה קונים איפה" onPress={onSplit} style={[styles.what, { paddingHorizontal: 8 }]} />
              <Button label="לכל החנויות" tone="plain" onPress={() => onRoute(false)} />
            </View>
          </View>
        ) : current && (
          <Pressable accessibilityRole="button" onPress={() => onOpen(current.basket.shop.id)} style={[styles.card, styles.row]}>
            <Basket {...contentsOf(current.basket)} size={72} tint={current.basket.full ? color.violet : ALMOST} />
            <View style={styles.what}>
              <Txt style={styles.name}>{shopName(current.basket.shop)}</Txt>
              <Txt numberOfLines={1} style={styles.hint}>
                {[current.basket.meters === null ? '' : `${farText(current.basket.meters)} ממך`, current.basket.shop.address].filter(Boolean).join('. ')}
              </Txt>
              <Txt style={[styles.hint, { color: current.basket.full ? FULL : color.danger }]}>
                {current.basket.full ? 'סל מלא' : lacking(current.basket.missing.length)}
              </Txt>
            </View>
            <Txt style={[styles.total, !current.basket.full && { color: color.ink }]}>{about(current.basket.total)}</Txt>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1, overflow: 'hidden' },
  notes: { position: 'absolute', top: 8, start: 10, end: 10, alignItems: 'flex-start', gap: 4 },
  note: { fontSize: 14, lineHeight: 20, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 13, overflow: 'hidden', backgroundColor: color.card },
  credit: { fontSize: 11, lineHeight: 15, paddingHorizontal: 6, borderRadius: 7, overflow: 'hidden', color: color.muted, backgroundColor: 'rgba(255,255,255,0.8)' },
  below: { position: 'absolute', start: 12, end: 12, gap: 10, alignItems: 'flex-start' },
  pill: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 23, borderBottomEndRadius: 5, backgroundColor: color.ink },
  pillText: { fontFamily: font.label, color: color.card },
  card: { width: '100%', maxWidth: 520, gap: 4, padding: 14, borderRadius: 22, backgroundColor: color.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  what: { flex: 1, minWidth: 0 },
  name: { fontFamily: font.label, fontSize: 18, lineHeight: 24 },
  hint: { fontSize: 14.5, lineHeight: 20, color: color.muted },
  total: { fontFamily: font.title, fontSize: 24, lineHeight: 32, color: color.violet },
  buttons: { flexDirection: 'row', gap: 6, marginTop: 6 },
});
