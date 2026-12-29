import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { itemText, weightText } from '../list/amounts.ts';
import type { Item } from '../list/list.ts';
import { benefitText } from '../settings/benefits.ts';
import type { OwnBenefit } from '../settings/settings.ts';
import type { Answer } from '../shop/answer.ts';
import type { ShopBasket } from '../shop/compare.ts';
import { farText } from '../shop/near.ts';
import { about, basis, exact, lacking, products as countOf, shopName } from '../shop/text.ts';
import { Button, Txt } from './basics.tsx';
import { Basket, Thing } from './Basket.tsx';
import { color, font } from './theme.ts';
import { AVERAGE, BackTo, NotThere, shared, ShopHere } from './whereParts.tsx';
import type { Buying, Contents, OnHide } from './whereParts.tsx';

type Props = Buying & {
  basket: ShopBasket; contents: Contents;
  /** What everything costs there. */
  inside: NonNullable<Answer['best']>;
  items: Map<string, Item>;
  /** Items that have no price here or anywhere. */
  unpriced: number;
  /** Items whose weight is an average. */
  estimated: ReadonlySet<string>;
  benefits: OwnBenefit[]; now: string; onBack: () => void; onHide: OnHide;
  /** null: nobody knows where it is. */
  onMap: (() => void) | null;
};

/** One branch: how full the basket is there, and what each item costs. */
export function ShopDetail({ basket: { shop, total, missing, full, meters }, contents, inside, items, unpriced, estimated, benefits, now, going, onShop, onBack, onHide, onMap }: Props) {
  const insets = useSafeAreaInsets();
  const { basket, priced } = inside;
  const reasons = new Map(basket.missing.map(({ lineId, reason }) => [lineId, reason]));
  const goodsOf = (id: string) => items.get(id) ?? { name: '', category: 'other' };
  const textOf = (id: string) => { const item = items.get(id); return item ? itemText(item) : ''; };
  const onCard = basket.receiptTotal !== basket.finalTotal;
  return (
    <View style={shared.screen}>
      <ScrollView contentContainerStyle={[shared.page, { paddingTop: insets.top + 10, paddingBottom: 30 }]}>
        <BackTo label="לכל החנויות" onPress={onBack} />
        <View style={styles.top}>
          <Basket {...contents} size={200} tint={full ? color.violet : ALMOST} inside={color.card} drop />
          <Txt accessibilityRole="header" style={styles.name}>{shopName(shop)}</Txt>
          <Txt style={[styles.total, !full && { color: color.ink }]}>{about(total)}</Txt>
          <Txt style={[shared.label, shared.center, { color: full ? FULL : color.danger }]}>
            {full ? 'סל מלא, הכול יש שם' : lacking(missing.length)}
          </Txt>
          {unpriced > 0 && <Txt style={[shared.warning, shared.center]}>{`לא כולל ${countOf(unpriced)} בלי מחיר.`}</Txt>}
          <Txt style={[shared.hint, shared.center]}>
            {[meters === null ? '' : `${farText(meters)} ממך`, shop.address, `הערכה, לפי ${basis(shop, now)}`].filter(Boolean).join('. ')}
          </Txt>
        </View>
        <View style={[shared.card, styles.list]}>
          {missing.map((id) => (
            <View key={id} style={[shared.row, shared.under]}>
              <Thing {...goodsOf(id)} faded />
              <Txt style={shared.what}>{textOf(id)}</Txt>
              <Txt style={[shared.label, { color: color.danger }]}>{reasons.get(id) === 'otherMeasure' ? 'במידה אחרת' : 'אין שם'}</Txt>
            </View>
          ))}
          {priced.map(({ id, product, byWeight, amount, regular, price, promo }) => (
            <View key={id} style={[shared.row, shared.under]}>
              <Thing {...goodsOf(id)} />
              <View style={shared.what}>
                <Txt>{textOf(id) || product}</Txt>
                <Txt style={styles.small}>{`${product}, ${byWeight ? `${estimated.has(id) ? 'בערך ' : ''}${weightText(amount)}` : `${amount} יח׳`}`}</Txt>
                {promo !== null && <Txt style={styles.small}>{`במבצע במקום ${exact(regular)}${promo ? `: ${promo}` : ''}`}</Txt>}
              </View>
              <Txt style={shared.label}>{exact(price)}</Txt>
            </View>
          ))}
          {priced.some(({ id, byWeight }) => byWeight && estimated.has(id)) && <Txt style={[shared.hint, styles.average]}>{AVERAGE}</Txt>}
          {basket.benefits.map(({ id, amount }) => {
            const benefit = benefits.find((one) => one.id === id);
            return benefit && (
              <View key={id} style={[shared.row, shared.under]}>
                <Txt style={shared.what}>{benefitText(benefit).title}</Txt>
                <Txt style={shared.label}>{`${exact(amount)} פחות`}</Txt>
              </View>
            );
          })}
          <View style={shared.row}>
            <View style={shared.what}>
              <Txt style={shared.label}>סך הכול</Txt>
              {onCard && <Txt style={styles.small}>{`בקבלה יופיע ${exact(basket.receiptTotal)}, והנחת הכרטיס תרד בחיוב.`}</Txt>}
            </View>
            <Txt style={[shared.label, { color: color.violet }]}>{exact(basket.finalTotal)}</Txt>
          </View>
        </View>
        <NotThere shop={shop} onHide={onHide} />
      </ScrollView>
      {(onShop || onMap) && (
        <View style={[shared.bar, styles.bar, { paddingBottom: insets.bottom + 14 }]}>
          {onShop && <View style={shared.what}><ShopHere going={going} shop={shop} onShop={onShop} /></View>}
          {onMap && <Button label="על המפה" tone="pale" onPress={onMap} style={!onShop && shared.what} />}
        </View>
      )}
    </View>
  );
}

/** A basket that isn't full is paler. */
export const ALMOST = '#8D83B5';
/** The leaf of the logo, dark enough to read. */
export const FULL = '#2B6F3C';

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: 2 },
  name: { fontFamily: font.title, fontSize: 26, lineHeight: 34, marginTop: 8, textAlign: 'center' },
  total: { fontFamily: font.title, fontSize: 40, lineHeight: 50, color: color.violet },
  list: { gap: 0, paddingVertical: 4 },
  average: { paddingVertical: 8 },
  small: { fontSize: 14, lineHeight: 19, color: color.muted },
  bar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
});
