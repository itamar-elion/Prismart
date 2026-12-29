import { findMatch } from '@prismart/match';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setMatch, view } from '../list/list.ts';
import type { Item } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import type { Products } from '../match/products.ts';
import { benefitText } from '../settings/benefits.ts';
import { hidePlace, settingsOf, setTrip } from '../settings/settings.ts';
import type { OwnBenefit } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { linesOf } from '../shop/answer.ts';
import type { Answer } from '../shop/answer.ts';
import type { Shop } from '../shop/prices.ts';
import { about, age, basis, exact, inShop, products as countOf, shopName } from '../shop/text.ts';
import { useAnswer } from '../shop/useAnswer.ts';
import type { Ask } from '../shop/useAnswer.ts';
import { sameShop } from '../trips/shopping.ts';
import type { TripShop } from '../trips/trips.ts';
import { AwayPlaces } from './AwayPlaces.tsx';
import { Button, Chip, Icon, Txt } from './basics.tsx';
import { ProductLine } from './ProductPicker.tsx';
import { color, font, SECOND } from './theme.ts';

/** A shop that is known only from receipts has no branch that a trip could be priced by. */
const tripShop = (shop: Shop): TripShop =>
  (shop.fromReceipts ? { id: null, chain: null, name: shopName(shop) } : { id: shop.id, chain: shop.chain, name: shopName(shop) });

/** How many old branches are named before the rest are only counted. */
const MOST_NAMED = 4;

type Props = {
  list: ListStore; settings: SettingsStore; products: Products; ask: Ask; onClose: () => void;
  /** Starts shopping there. */
  onShop: ((shop: TripShop) => void) | null;
  /** The shop of the trip that is going on. */
  going: () => TripShop | null;
};

/** One answer first; everything it rests on is below it. */
export function WhereScreen({ list, settings, products, ask, onClose, onShop, going }: Props) {
  const { state } = useSyncExternalStore(list.subscribe, list.get, list.get);
  const own = settingsOf(useSyncExternalStore(settings.subscribe, settings.get, settings.get).state);
  const [ignored, setIgnored] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => back.remove();
  }, [onClose]);

  const snapshot = view(state);
  const { shown, failed, retry, working } = useAnswer(ask, linesOf(snapshot), own);
  const items = new Map(snapshot.items.map((item) => [item.id, item]));
  const names = (ids: string[]) => ids.flatMap((id) => items.get(id)?.name ?? []).join(', ');
  const { best, split } = shown?.answer ?? { best: null, split: null };
  const hide = (place: { id: string; name: string }) => settings.change((now) => hidePlace(now, place, Date.now()));

  return (
    <ScrollView
      style={styles.screen} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40 }]}
    >
      <View style={styles.header}>
        <Txt accessibilityRole="header" style={styles.title}>איפה לקנות</Txt>
        <Button label="חזרה לרשימה" tone="plain" style={styles.link} onPress={onClose} />
      </View>

      {working && <Txt accessibilityLiveRegion="polite" style={styles.hint}>{shown ? 'מעדכנים את התשובה…' : 'משווים מחירים…'}</Txt>}
      {failed && (
        <View style={styles.card}>
          <Txt accessibilityLiveRegion="polite">
            {shown ? 'לא הצלחנו לעדכן את המחירים. התשובה למטה היא מהבדיקה הקודמת.' : 'לא הצלחנו לקבל מחירים כרגע. כדאי לבדוק את החיבור ולנסות שוב.'}
          </Txt>
          <Button label="לנסות שוב" tone="pale" onPress={retry} />
        </View>
      )}

      {shown && !best && <View style={styles.card}><Txt>{whyNone(shown.answer, shown.lines.lines.length, shown.now)}</Txt></View>}
      {shown && best && (
        <View style={styles.best}>
          <Txt accessibilityRole="header" style={styles.shop}>{shopName(best.shop)}</Txt>
          <Txt style={styles.total}>{`בערך ${about(best.basket.finalTotal)}`}</Txt>
          <Uncounted count={shown.lines.unmatched.length + best.basket.missing.length} />
          <Txt style={styles.hint}>
            {`${best.shop.address ? `${best.shop.address}. ` : ''}זו הערכה, לפי ${basis(best.shop, shown.now)}.`}
          </Txt>
          {onShop && (
            <ShopHere key={best.shop.id} going={going} shop={tripShop(best.shop)} onShop={onShop} />
          )}
          <NotThere key={best.shop.id} shop={best.shop} onHide={hide} />
        </View>
      )}

      {best && split && ignored !== split.shop.id && (
        <View style={[styles.card, styles.second]}>
          <Txt accessibilityRole="header" style={styles.offer}>
            {`${countOf(split.split.movedLineIds.length)} שווה לקנות ${inShop(shopName(split.shop))}`}
          </Txt>
          <Txt style={styles.saving}>{`חיסכון של ${about(split.split.saving)}`}</Txt>
          <Txt>{names(split.split.movedLineIds)}</Txt>
          <View>
            <Txt style={styles.hint}>{`${shopName(best.shop)}: בערך ${about(split.split.main.finalTotal)}`}</Txt>
            <Txt style={styles.hint}>{`${shopName(split.shop)}: בערך ${about(split.split.second.finalTotal)}, לפי ${basis(split.shop, shown!.now)}`}</Txt>
          </View>
          <View style={styles.buttons}>
            <Button
              label="לחלק לשתי קניות"
              onPress={() => {
                const trip = { main: shopName(best.shop), second: shopName(split.shop), moved: split.split.movedLineIds };
                settings.change((now) => setTrip(now, trip, Date.now()));
                onClose();
              }}
            />
            <Button label="לא הפעם" tone="plain" onPress={() => setIgnored(split.shop.id)} />
          </View>
          <NotThere key={split.shop.id} shop={split.shop} onHide={hide} />
        </View>
      )}

      {shown && (
        <>
          <Unpriced answer={shown.answer} lines={shown.lines} names={names}>
            {shown.lines.unmatched.flatMap((id) => items.get(id) ?? []).map((item) => (
              <View key={item.id} style={styles.choose}>
                <Txt style={styles.label}>{item.name}</Txt>
                <ProductLine
                  products={products} item={item} match={findMatch(snapshot.matches, item.name)}
                  onChoose={(choice) => list.change((now) => setMatch(now, item.name, choice, Date.now()))}
                />
              </View>
            ))}
          </Unpriced>
          {best && (
            <View style={styles.card}>
              <Fold title={shown.answer.cheapest.length > 1 ? `${CHEAPEST[shown.answer.cheapest.length]} הזולים` : 'הסניף היחיד שהושווה'}>
                <Cheapest answer={shown.answer} now={shown.now} />
              </Fold>
              <Fold title="מחיר לכל מוצר"><ByItem best={best} items={items} benefits={own.benefits} /></Fold>
            </View>
          )}
          <Old old={best ? shown.answer.old : []} />
        </>
      )}
      {own.away.length > 0 && (
        <View style={styles.card}>
          <Fold title="לא קונים שם"><AwayPlaces away={own.away} change={settings.change} /></Fold>
        </View>
      )}
    </ScrollView>
  );
}

const CHEAPEST = ['', '', 'שני הסניפים', 'שלושת הסניפים'];

function whyNone({ compared, old }: Answer, lines: number, now: string): string {
  if (!lines) return 'עוד לא נבחרו מוצרים אמיתיים לפריטים שברשימה, ולכן אין מחירים להשוות.';
  if (compared) return 'המוצרים שנבחרו לא נמכרים באף אחד מהסניפים שהושוו.';
  if (!old.length) return 'כל הסניפים סומנו ״לא קונים שם״. אפשר להחזיר סניפים למטה.';
  const latest = old.map(({ asOf }) => asOf).sort().at(-1)!;
  return `המחירים האחרונים שיש לנו הם ${age(latest, now)}. זה ישן מדי בשביל להמליץ איפה לקנות.`;
}

function Uncounted({ count }: { count: number }) {
  return count > 0 ? <Txt style={styles.warning}>{`לא כולל ${countOf(count)} בלי מחיר. הפירוט למטה.`}</Txt> : null;
}

/** A household has one trip at a time, so someone may be in the middle of it in another shop. */
function ShopHere({ going, shop, onShop }: { going: () => TripShop | null; shop: TripShop; onShop: (shop: TripShop) => void }) {
  const [other, setOther] = useState<TripShop | null>(null);
  const press = () => {
    const now = going();
    if (now && !sameShop(now, shop)) setOther(now);
    else onShop(shop);
  };
  if (!other) return <Button label="לקנות כאן" style={styles.go} onPress={press} />;
  return (
    <>
      <Txt accessibilityLiveRegion="polite">{`יש כבר קנייה פתוחה ${inShop(other.name)}, ואולי מישהו נמצא שם עכשיו. להעביר אותה לכאן?`}</Txt>
      <Button label="להעביר לכאן" style={styles.go} onPress={() => onShop(shop)} />
      <Button label="להשאיר שם" tone="plain" onPress={() => setOther(null)} />
    </>
  );
}

/** The cheapest branch is useless when it is across town, so it takes two taps to never see it again. */
function NotThere({ shop, onHide }: { shop: Shop; onHide: (place: { id: string; name: string }) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button label="לא קונים שם" tone="plain" aria-expanded={open} accessibilityLabel={`לא קונים ${inShop(shopName(shop))}`} style={styles.link} onPress={() => setOpen(!open)} />
      {open && (
        <View style={styles.chips}>
          <Chip label="להסתיר את הסניף" onPress={() => onHide({ id: shop.id, name: shopName(shop) })} />
          {!shop.fromReceipts && <Chip label={`להסתיר את כל ${shop.chainName}`} onPress={() => onHide({ id: shop.chain, name: shop.chainName })} />}
        </View>
      )}
    </>
  );
}

type UnpricedProps = { answer: Answer; lines: ReturnType<typeof linesOf>; names: (ids: string[]) => string; children: ReactNode[] };

/** What the total leaves out, and what it had to assume. */
function Unpriced({ answer: { best, soldNowhere }, lines, names, children }: UnpricedProps) {
  const nowhere = new Set(soldNowhere);
  const missing = (best?.basket.missing ?? []).filter(({ lineId }) => !nowhere.has(lineId));
  const lacks = (reason: string) => missing.filter((line) => line.reason === reason).map(({ lineId }) => lineId);
  const priced = new Set(best?.basket.lines.map(({ lineId }) => lineId));
  const shops = [...new Set(lines.fixedLines.map(({ shop }) => shop))];
  const here = best ? inShop(shopName(best.shop)) : '';
  const notes: [string, string][] = [
    [`אין ${here}`, names(lacks('notSold'))],
    [`נמכר ${here} במידה אחרת, במשקל או ביחידות`, names(lacks('otherMeasure'))],
    ['בלי מחיר באף סניף שהושווה', best ? names(soldNowhere) : ''],
    ['חושב לפי קילו אחד לכל יחידה ברשימה', names(lines.weightAssumed.filter((id) => priced.has(id)))],
    ['נקנה בחנות קבועה, ולכן לא חושב', shops.map((shop) => `${shop} (${names(lines.fixedLines.filter((line) => line.shop === shop).map(({ id }) => id))})`).join(', ')],
  ];
  const told = notes.filter(([, text]) => text);
  if (!told.length && !children.length) return null;
  return (
    <View style={styles.card}>
      {children.length > 0 && <Txt accessibilityRole="header" style={styles.group}>חסר להם מוצר</Txt>}
      {children}
      {told.map(([title, text]) => (
        <View key={title}>
          <Txt style={styles.label}>{title}</Txt>
          <Txt style={styles.hint}>{text}</Txt>
        </View>
      ))}
    </View>
  );
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={styles.fold}>
        <Txt style={[styles.label, styles.what]}>{title}</Txt>
        <Icon name={open ? 'up' : 'down'} tint={color.muted} size={18} />
      </Pressable>
      {open && children}
    </View>
  );
}

function Row({ title, details, price }: { title: string; details: string[]; price: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.what}>
        <Txt>{title}</Txt>
        {details.filter(Boolean).map((line) => <Txt key={line} style={styles.hint}>{line}</Txt>)}
      </View>
      <Txt style={styles.price}>{price}</Txt>
    </View>
  );
}

function Cheapest({ answer: { cheapest, compared }, now }: { answer: Answer; now: string }) {
  return (
    <View>
      {cheapest.map(({ shop, row }) => (
        <Row
          key={shop.id} title={shopName(shop)} price={about(row.finalTotal)}
          details={[row.missing ? `בלי ${countOf(row.missing)} שאין שם` : '', shop.fromReceipts ? `לפי ${basis(shop, now)}` : basis(shop, now)]}
        />
      ))}
      <Txt style={styles.hint}>
        {`${compared === 1 ? 'הושווה סניף אחד' : `הושוו ${compared} סניפים`}. למה שחסר בסניף חושב המחיר הגבוה ביותר בסניפים האחרים, כדי שסניף לא ייראה זול רק כי אין בו הכול.`}
      </Txt>
    </View>
  );
}

function ByItem({ best: { basket, priced }, items, benefits }: { best: NonNullable<Answer['best']>; items: Map<string, Item>; benefits: OwnBenefit[] }) {
  const onCard = basket.receiptTotal !== basket.finalTotal;
  return (
    <View>
      {priced.map(({ id, product, byWeight, amount, regular, price, promo }) => (
        <Row
          key={id} title={items.get(id)?.name ?? product} price={exact(price)}
          details={[
            `${product}, ${byWeight ? `${amount / 1000} ק״ג` : `${amount} יח׳`}`,
            promo === null ? '' : `במבצע במקום ${exact(regular)}${promo ? `: ${promo}` : ''}`,
          ]}
        />
      ))}
      {basket.benefits.map(({ id, amount }) => {
        const benefit = benefits.find((one) => one.id === id);
        return benefit && <Row key={id} title={benefitText(benefit).title} details={[]} price={`${exact(amount)} פחות`} />;
      })}
      <Row title="סך הכול" details={onCard ? [`בקבלה יופיע ${exact(basket.receiptTotal)}, והנחת הכרטיס תרד בחיוב.`] : []} price={exact(basket.finalTotal)} />
    </View>
  );
}

function Old({ old }: { old: Shop[] }) {
  if (!old.length) return null;
  const named = old.slice(0, MOST_NAMED).map(shopName).join(', ');
  return (
    <Txt style={styles.hint}>
      {`לא הושוו, כי המחירים שלהם בני יותר מיומיים: ${named}${old.length > MOST_NAMED ? ` ועוד ${old.length - MOST_NAMED}` : ''}.`}
    </Txt>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 14, paddingHorizontal: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { fontFamily: font.title, fontSize: 30, lineHeight: 40 },
  link: { alignSelf: 'flex-start', paddingHorizontal: 4 },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  card: { gap: 10, padding: 16, borderRadius: 18, backgroundColor: color.card },
  best: { gap: 4, padding: 18, paddingBottom: 6, borderRadius: 22, backgroundColor: color.violetPale },
  shop: { fontFamily: font.title, fontSize: 25, lineHeight: 33 },
  total: { fontFamily: font.title, fontSize: 34, lineHeight: 44, color: color.violet },
  go: { marginTop: 10 },
  warning: { color: color.danger, fontSize: 16, lineHeight: 22 },
  second: { borderStartWidth: 7, borderColor: SECOND, paddingBottom: 6 },
  offer: { fontFamily: font.label, fontSize: 19, lineHeight: 26 },
  saving: { fontFamily: font.title, fontSize: 23, lineHeight: 30, color: SECOND },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  group: { fontFamily: font.title, fontSize: 19, lineHeight: 26 },
  label: { fontFamily: font.label },
  choose: { gap: 2 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 8 },
  what: { flex: 1, minWidth: 0 },
  price: { fontFamily: font.label, color: color.violet },
});
