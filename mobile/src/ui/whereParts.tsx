import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Shop } from '../shop/prices.ts';
import { inShop, shopName } from '../shop/text.ts';
import { sameShop } from '../trips/shopping.ts';
import type { TripShop } from '../trips/trips.ts';
import { Button, Chip, Icon, Txt } from './basics.tsx';
import type { Goods } from './Basket.tsx';
import { color, font } from './theme.ts';

/** Said wherever such a weight stands behind a price. */
export const AVERAGE = 'את מה שסופרים ביחידות חישבנו לפי משקל ממוצע, אז המחיר בקופה יהיה קצת שונה.';

export type Contents = { there: Goods[]; missing: Goods[] };

export type OnHide = (place: { id: string; name: string }) => void;

export type Buying = {
  /** Starts shopping there. */
  onShop: ((shop: TripShop) => void) | null;
  /** The shop of the trip that is going on. */
  going: () => TripShop | null;
};

/** A shop that is known only from receipts has no branch that a trip could be priced by. */
const tripShop = (shop: Shop): TripShop =>
  (shop.fromReceipts ? { id: null, chain: null, name: shopName(shop) } : { id: shop.id, chain: shop.chain, name: shopName(shop) });

/** A household has one trip at a time, so someone may be in the middle of it in another shop. */
export function ShopHere({ going, shop: at, onShop }: { going: Buying['going']; shop: Shop; onShop: (shop: TripShop) => void }) {
  const [other, setOther] = useState<TripShop | null>(null);
  const shop = tripShop(at);
  const press = () => {
    const now = going();
    if (now && !sameShop(now, shop)) setOther(now);
    else onShop(shop);
  };
  if (!other) return <Button label="לקנות כאן" onPress={press} />;
  return (
    <View style={{ gap: 6 }}>
      <Txt accessibilityLiveRegion="polite">{`יש כבר קנייה פתוחה ${inShop(other.name)}, ואולי מישהו נמצא שם עכשיו. להעביר אותה לכאן?`}</Txt>
      <Button label="להעביר לכאן" onPress={() => onShop(shop)} />
      <Button label="להשאיר שם" tone="plain" onPress={() => setOther(null)} />
    </View>
  );
}

/** The cheapest branch is useless when it is across town, so it takes two taps to never see it again. */
export function NotThere({ shop, onHide }: { shop: Shop; onHide: OnHide }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button label="לא קונים שם" tone="plain" aria-expanded={open} accessibilityLabel={`לא קונים ${inShop(shopName(shop))}`} style={shared.link} onPress={() => setOpen(!open)} />
      {open && (
        <View style={shared.chips}>
          <Chip label="להסתיר את הסניף" onPress={() => onHide({ id: shop.id, name: shopName(shop) })} />
          {!shop.fromReceipts && <Chip label={`להסתיר את כל ${shop.chainName}`} onPress={() => onHide({ id: shop.chain, name: shop.chainName })} />}
        </View>
      )}
    </>
  );
}

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={shared.fold}>
        <Txt style={[shared.label, shared.what]}>{title}</Txt>
        <Icon name={open ? 'up' : 'down'} tint={color.muted} size={18} />
      </Pressable>
      {open && children}
    </View>
  );
}

export function BackTo({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [shared.back, pressed && { opacity: 0.6 }]}>
      <Icon name="back" />
      <Txt style={shared.backText}>{label}</Txt>
    </Pressable>
  );
}

export const shared = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 16, paddingHorizontal: 18 },
  link: { alignSelf: 'flex-start', paddingHorizontal: 4 },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  card: { gap: 10, padding: 16, borderRadius: 20, backgroundColor: color.card },
  warning: { color: color.danger, fontSize: 15, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  group: { fontFamily: font.title, fontSize: 19, lineHeight: 26 },
  label: { fontFamily: font.label },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 44, marginStart: -6 },
  backText: { fontFamily: font.label, color: color.violet },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 7 },
  under: { borderBottomWidth: 1, borderColor: '#F3EBDA' },
  what: { flex: 1, minWidth: 0 },
  center: { textAlign: 'center' },
  /** What stays at the bottom while the rest scrolls. */
  bar: { padding: 14, paddingHorizontal: 18, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.cream },
});
