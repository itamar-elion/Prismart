import type { OwnSplit } from '@prismart/basket';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { itemText } from '../list/amounts.ts';
import type { Item } from '../list/list.ts';
import type { Divided } from '../shop/answer.ts';
import { farText, metersTo, pointOf } from '../shop/near.ts';
import type { Shop } from '../shop/prices.ts';
import { about, basis, exact, inShop, products as countOf, shopName } from '../shop/text.ts';
import { Button, Txt } from './basics.tsx';
import { Basket, Thing } from './Basket.tsx';
import { color, font, SECOND } from './theme.ts';
import { AVERAGE, BackTo, NotThere, shared } from './whereParts.tsx';
import type { OnHide } from './whereParts.tsx';

type Props = {
  divided: Divided; items: Map<string, Item>; now: string;
  /** Items whose weight is an average. */
  estimated: ReadonlySet<string>;
  /** Moves an item to the other basket. */
  onMove: (id: string, toSecond: boolean) => void;
  onAccept: () => void; onBack: () => void; onHide: OnHide;
  onMap: (() => void) | null;
};

/** The saving as the rounded totals beside it show it. With items the first shop lacks, the totals are of different shopping. */
export function savingOf({ single, main, second, saving, movedLineIds }: OwnSplit): number {
  const sold = new Set(single.lines.map(({ lineId }) => lineId));
  if (movedLineIds.some((id) => !sold.has(id))) return saving;
  return 100 * (Math.round(single.finalTotal / 100) - Math.round((main.finalTotal + second.finalTotal) / 100));
}

/** What the split saves, against one basket at the first shop. */
export function splitText({ main, split }: Divided): string {
  const { single, movedLineIds } = split;
  const saving = savingOf(split);
  const sold = new Set(single.lines.map(({ lineId }) => lineId));
  const extra = movedLineIds.filter((id) => !sold.has(id)).length;
  const less = `${about(Math.abs(saving))} ${saving > 0 ? 'פחות' : 'יותר'}`;
  // Under half a shekel either way is written as nothing.
  const same = Math.abs(saving) < 50;
  const there = inShop(shopName(main));
  if (extra) return `כולל ${countOf(extra)} שאין ${there}.${same ? '' : ` על השאר משלמים ${less}.`}`;
  return same ? `אותו מחיר כמו סל אחד ${there}` : `${less} מסל אחד ${there} (${about(single.finalTotal)})`;
}

/** Two baskets, and which of them each item goes into. */
export function SplitScreen({ divided, items, estimated, now, onMove, onAccept, onBack, onHide, onMap }: Props) {
  const insets = useSafeAreaInsets();
  const { main, second, split, prices } = divided;
  const between = metersTo(pointOf(main), second);
  const moved = new Set(split.movedLineIds);
  const rows = [...items.values()].filter(({ id }) => prices.main.has(id) || prices.second.has(id));
  const unpriced = [...items.values()].filter(({ id }) => !prices.main.has(id) && !prices.second.has(id));
  const goods = (ids: { lineId: string }[]) => ids.flatMap(({ lineId }) => items.get(lineId) ?? []);
  const both = split.main.lines.length > 0 && split.second.lines.length > 0;
  const side = (shop: Shop, basket: typeof split.main, tint: string) => (
    <View style={styles.side}>
      <Basket there={goods(basket.lines)} size={132} tint={tint} inside={color.card} />
      <Txt style={styles.name}>{shopName(shop)}</Txt>
      <Txt style={[styles.total, { color: tint }]}>{about(basket.finalTotal)}</Txt>
      <Txt style={[shared.hint, shared.center]}>{countOf(basket.lines.length)}</Txt>
    </View>
  );
  const choice = (item: Item, shop: Shop, price: number | undefined, on: boolean, tint: string, pale: string, toSecond: boolean) => (
    <Pressable
      accessibilityRole="button" disabled={price === undefined} aria-selected={on}
      accessibilityLabel={`${item.name} ${inShop(shopName(shop))}, ${price === undefined ? 'אין שם' : exact(price)}`}
      onPress={() => onMove(item.id, toSecond)} style={[styles.choice, { backgroundColor: on ? tint : pale }, price === undefined && { opacity: 0.6 }]}
    >
      <Txt style={[styles.choiceText, on && { color: color.card }]}>{price === undefined ? 'אין' : exact(price)}</Txt>
    </Pressable>
  );

  return (
    <View style={shared.screen}>
      <ScrollView contentContainerStyle={[shared.page, { paddingTop: insets.top + 10, paddingBottom: 30 }]}>
        <BackTo label="לכל החנויות" onPress={onBack} />
        <View>
          <Txt accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
            {`${both ? 'שני סלים' : 'סל אחד'}, ${about(split.main.finalTotal + split.second.finalTotal)}`}
          </Txt>
          <Txt style={{ color: color.muted }}>{splitText(divided)}</Txt>
        </View>
        <View style={styles.sides}>
          {side(main, split.main, color.violet)}
          {side(second, split.second, SECOND)}
        </View>
        {onMap && between !== null && (
          <View style={styles.between}>
            <Txt style={[shared.hint, shared.what]}>{`ביניהן ${farText(between)} בקו אוויר`}</Txt>
            <Button label="על המפה" tone="plain" onPress={onMap} />
          </View>
        )}
        <View>
          <Txt accessibilityRole="header" style={shared.group}>מה קונים איפה</Txt>
          <Txt style={shared.hint}>לחיצה על מחיר מעבירה את המוצר לסל של אותה חנות.</Txt>
        </View>
        <View style={[shared.card, styles.list]}>
          <View style={[styles.row, shared.under]}>
            <View style={shared.what} />
            <Txt numberOfLines={2} style={[styles.head, { color: color.violet }]}>{shopName(main)}</Txt>
            <Txt numberOfLines={2} style={[styles.head, { color: SECOND }]}>{shopName(second)}</Txt>
          </View>
          {rows.map((item) => (
            <View key={item.id} style={[styles.row, shared.under]}>
              <Thing name={item.name} category={item.category} size={24} />
              <Txt style={shared.what}>{itemText(item)}</Txt>
              {choice(item, main, prices.main.get(item.id), !moved.has(item.id) && prices.main.has(item.id), color.violet, '#F3F0FF', false)}
              {choice(item, second, prices.second.get(item.id), moved.has(item.id), SECOND, '#EAF3FB', true)}
            </View>
          ))}
        </View>
        {unpriced.length > 0 && (
          <Txt style={shared.hint}>{`בלי מחיר בשתי החנויות, ונשארים ברשימה של ${shopName(main)}: ${unpriced.map(({ name }) => name).join(', ')}.`}</Txt>
        )}
        {rows.some(({ id }) => estimated.has(id)) && <Txt style={shared.hint}>{AVERAGE}</Txt>}
        <Txt style={shared.hint}>{`הערכה. ${shopName(main)}: ${basis(main, now)}. ${shopName(second)}: ${basis(second, now)}.`}</Txt>
        <NotThere key={second.id} shop={second} onHide={onHide} />
      </ScrollView>
      <View style={[shared.bar, { paddingBottom: insets.bottom + 14 }]}>
        <Button label="לפצל לשתי קניות" disabled={!both} onPress={onAccept} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.title, fontSize: 27, lineHeight: 35 },
  sides: { flexDirection: 'row', gap: 12 },
  side: { flex: 1, minWidth: 0, alignItems: 'center' },
  name: { fontFamily: font.label, lineHeight: 22, marginTop: 6, textAlign: 'center' },
  total: { fontFamily: font.title, fontSize: 26, lineHeight: 34 },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  list: { gap: 0, paddingVertical: 2, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 54, paddingVertical: 5 },
  head: { width: 76, fontFamily: font.label, fontSize: 13, lineHeight: 17, textAlign: 'center' },
  choice: { width: 76, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  choiceText: { fontFamily: font.label, fontSize: 15, color: '#5C5480' },
});
