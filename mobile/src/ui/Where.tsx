import { amountOf, findMatch } from '@prismart/match';
import type { Choice } from '@prismart/match';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { BackHandler, Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { itemText } from '../list/amounts.ts';
import { category } from '../list/categories.ts';
import { setMatch, view } from '../list/list.ts';
import type { Item, Snapshot } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import type { Products } from '../match/products.ts';
import { hidePlace, settingsOf, setTrip } from '../settings/settings.ts';
import type { Settings } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import type { Answer, Divided } from '../shop/answer.ts';
import { basketLines, categoryBaskets, matchesOf, placeBaskets } from '../shop/baskets.ts';
import type { BasketPrice, SubBasket } from '../shop/baskets.ts';
import { movedAtFirst, shopBaskets } from '../shop/compare.ts';
import type { Order, ShopBasket } from '../shop/compare.ts';
import { farText, pointOf } from '../shop/near.ts';
import type { Shop } from '../shop/prices.ts';
import { about, age, basis, inShop, products as countOf, shopName } from '../shop/text.ts';
import { useAnswer } from '../shop/useAnswer.ts';
import type { Ask, Shown } from '../shop/useAnswer.ts';
import { useBaskets, useGuesses } from '../shop/useBaskets.ts';
import { useHere } from '../shop/useHere.ts';
import type { Here } from '../shop/useHere.ts';
import { AwayPlaces } from './AwayPlaces.tsx';
import { Button, Chip, Icon, Txt } from './basics.tsx';
import { Basket } from './Basket.tsx';
import { CompareMap } from './CompareMap.tsx';
import type { Pair } from './CompareMap.tsx';
import { ProductLine } from './ProductPicker.tsx';
import { ALMOST, ShopDetail } from './ShopDetail.tsx';
import { savingOf, SplitScreen } from './SplitScreen.tsx';
import { color, font, placeColor } from './theme.ts';
import { Fold, shared, ShopHere } from './whereParts.tsx';
import type { Buying, Contents } from './whereParts.tsx';

/** How many old branches are named before the rest are only counted. */
const MOST_NAMED = 4;
/** How many branches are in sight before the rest are asked for. */
const FIRST_ROWS = 8;
/** On a phone this low the offer would cover the best basket, so it begins small. */
const SHORT = 620;

type Props = Buying & {
  /** The basket to begin with. null: choose one. */
  start: string | null;
  list: ListStore; settings: SettingsStore; products: Products; ask: Ask; onClose: () => void;
};

/** First which basket, then every place to buy it. */
export function WhereScreen({ start, ...props }: Props) {
  const { list, settings, products, ask, onClose } = props;
  const { state } = useSyncExternalStore(list.subscribe, list.get, list.get);
  const own = settingsOf(useSyncExternalStore(settings.subscribe, settings.get, settings.get).state);
  const snapshot = view(state);
  const guesses = useGuesses(products, snapshot);
  const places = placeBaskets(snapshot);
  const parts = categoryBaskets(snapshot);
  const all = [...places, ...parts];
  const costs = useBaskets(ask, all, snapshot.matches, guesses, own);
  const [chosen, setChosen] = useState(start);
  const only = all.length === 1 ? all[0] : undefined;
  const basket = all.find(({ key }) => key === chosen) ?? only;
  // From a price on the list, back is the list.
  const back = only || (start !== null && chosen === start) ? null : () => setChosen(null);

  const step = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const pressed = BackHandler.addEventListener('hardwareBackPress', () => { (step.current ?? (basket && back ? back : onClose))(); return true; });
    return () => pressed.remove();
  });

  if (basket) return <BasketScreen key={basket.key} {...props} basket={basket} snapshot={snapshot} guesses={guesses} own={own} onBack={back} step={step} />;
  return <BasketPicker places={places} parts={parts} costs={costs} onChoose={setChosen} onClose={onClose} />;
}

type PickerProps = {
  places: SubBasket[]; parts: SubBasket[]; costs: ReadonlyMap<string, BasketPrice> | null; onChoose: (key: string) => void; onClose: () => void;
};

function BasketPicker({ places, parts, costs, onChoose, onClose }: PickerProps) {
  const insets = useSafeAreaInsets();
  const shops = places.flatMap(({ place }) => place ?? []);
  const row = (basket: SubBasket) => {
    const total = costs?.get(basket.key)?.total ?? null;
    const price = total === null ? '' : `בערך ${about(total)}`;
    return (
      <Pressable
        key={basket.key} accessibilityRole="button" accessibilityLabel={[basketName(basket), countOf(basket.items.length), price].filter(Boolean).join(', ')}
        onPress={() => onChoose(basket.key)}
        style={({ pressed }) => [styles.basket, { borderStartColor: placeColor(basket.place, shops) }, pressed && { opacity: 0.6 }]}
      >
        <View style={shared.what}>
          <Txt style={styles.name}>{basketName(basket)}</Txt>
          <Txt style={shared.hint}>{countOf(basket.items.length)}</Txt>
        </View>
        <Txt style={styles.cost}>{price}</Txt>
        <Icon name="forward" size={18} />
      </Pressable>
    );
  };
  return (
    <ScrollView style={shared.screen} contentContainerStyle={[shared.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40 }]}>
      <View style={styles.header}>
        <Txt accessibilityRole="header" style={styles.title}>איזה סל להשוות?</Txt>
        <Button label="חזרה לרשימה" tone="plain" style={shared.link} onPress={onClose} />
      </View>
      {places.length === 0 && <Txt style={shared.hint}>אין ברשימה מה להשוות.</Txt>}
      {places.map(row)}
      {parts.length > 0 && <Txt accessibilityRole="header" style={shared.group}>רק חלק מהסופר</Txt>}
      {parts.map(row)}
      {places.length > 0 && <Txt style={shared.hint}>המחיר ליד כל סל הוא הערכה, בסניף הזול ביותר שמצאנו לו.</Txt>}
    </ScrollView>
  );
}

const titleOf = (item: Item | undefined) => (item ? [amountOf(item).title] : []);

const basketName = ({ place, category: part }: SubBasket) => (part ? category(part).name : place ?? 'סופר');

type BasketProps = Omit<Props, 'start'> & {
  basket: SubBasket; snapshot: Snapshot; guesses: ReadonlyMap<string, Choice>; own: Settings;
  /** To the other baskets. null: there are none, or the person came straight here. */
  onBack: (() => void) | null;
  /** What the phone's own back button does here, when it isn't `onBack`. */
  step: { current: (() => void) | null };
};

/** Opened over the shops: one of them, or the split. */
type Inside = { shop: string } | { split: string };

/** Which shops have the whole basket, in a list or on a map. */
function BasketScreen({ basket, snapshot, guesses, own, onBack, step, list, settings, products, ask, onClose, onShop: shopAt, going }: BasketProps) {
  const [inside, setInside] = useState<Inside | null>(null);
  const [onMap, setOnMap] = useState(false);
  const [wanted, setWanted] = useState<Order>('cheap');
  const [onlyFull, setOnlyFull] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [route, setRoute] = useState(false);
  /** The second shop whose offer was made small. */
  const [small, setSmall] = useState<string | null>(null);
  const [moved, setMoved] = useState<string[] | null>(null);
  const here = useHere();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // A split and a trip are of the supermarket's whole basket; what a regular shop sells is not in them.
  const isWhole = basket.place === null && !basket.category;
  const onShop = basket.place === null ? shopAt : null;
  const matches = matchesOf(basket, snapshot.matches, guesses);
  const { shown, failed, retry, working } = useAnswer(ask, basketLines(basket, snapshot.matches, guesses), isWhole ? own : { ...own, secondStop: false });
  const items = new Map(basket.items.map((item) => [item.id, item]));
  const guessed = basket.place === null ? [] : basket.items.filter((item) => guesses.has(item.id) && !findMatch(snapshot.matches, item.name)?.choice);
  const estimated = new Set(shown?.lines.estimated);
  const names = (ids: string[]) => ids.flatMap((id) => titleOf(items.get(id))).join(', ');
  const best = shown?.answer.best ?? null;

  // A second stop is one that saves enough, or one that has what the best shop lacks.
  const other = shown?.answer.split?.shop ?? shown?.answer.rest?.shop ?? null;
  const offer = useMemo(() => {
    if (!shown?.answer.best || !other) return null;
    const ids = { main: shown.answer.best.shop.id, second: other.id };
    const sold = new Set(shown.at(other.id)?.basket.lines.map(({ lineId }) => lineId));
    return shown.divide(ids, movedAtFirst(shown.answer, (id) => sold.has(id)));
  }, [shown, other]);
  const divided = useMemo(
    () => (offer && moved ? shown!.divide({ main: offer.main.id, second: offer.second.id }, moved) : offer), [shown, offer, moved]);
  // Another answer may have another second shop, and what was moved for the first says nothing about it.
  const pairKey = offer && `${offer.main.id} ${offer.second.id}`;
  useEffect(() => { setMoved(null); setRoute(false); }, [pairKey]);

  const order = wanted === 'near' && here.at ? 'near' : 'cheap';
  const { full, almost } = shown ? shopBaskets(shown.answer, here.at, order) : NO_BASKETS;
  const all = [...full, ...almost];
  const canPlace = all.some(({ shop }) => pointOf(shop));
  const listed = onlyFull && full.length ? full : all;
  const nowhere = new Set(shown?.answer.soldNowhere);
  const asked = shown?.lines.lines.filter(({ id }) => !nowhere.has(id)).map(({ id }) => id) ?? [];
  const unpriced = shown ? shown.lines.unmatched.length + nowhere.size : 0;
  const contentsOf = ({ missing }: ShopBasket): Contents => {
    const lacks = new Set(missing);
    const goods = (gone: boolean) => asked.filter((id) => lacks.has(id) === gone).flatMap((id) => items.get(id) ?? []);
    return { there: goods(false), missing: goods(true) };
  };

  const open = inside && 'shop' in inside ? all.find(({ shop }) => shop.id === inside.shop) : undefined;
  const openBasket = open && shown!.at(open.shop.id);
  const splitting = inside && 'split' in inside && divided?.second.id === inside.split ? divided : null;
  const back = openBasket || splitting ? () => setInside(null) : onMap && canPlace ? () => setOnMap(false) : null;
  useEffect(() => { step.current = back; return () => { step.current = null; }; });

  const hide = (place: { id: string; name: string }) => {
    settings.change((now) => hidePlace(now, place, Date.now()));
    setInside(null);
  };
  const showOnMap = (id: string | null) => { setChosen(id); setRoute(id === null); setOnMap(true); setInside(null); };
  const sortBy = async (order: Order) => {
    setWanted(order);
    if (order === 'near' && !here.at) await here.find();
  };

  if (open && openBasket) {
    return (
      <ShopDetail
        key={open.shop.id} basket={open} contents={contentsOf(open)} inside={openBasket} items={items} unpriced={unpriced} estimated={estimated} benefits={own.benefits} now={shown!.now}
        going={going} onShop={onShop} onBack={() => setInside(null)} onHide={hide} onMap={pointOf(open.shop) && (() => showOnMap(open.shop.id))}
      />
    );
  }
  if (splitting) {
    const { main, second, split } = splitting;
    return (
      <SplitScreen
        divided={splitting} items={items} estimated={estimated} now={shown!.now} onBack={() => setInside(null)} onHide={hide}
        onMove={(id, toSecond) => setMoved([...split.movedLineIds.filter((one) => one !== id), ...(toSecond ? [id] : [])])}
        onAccept={() => {
          const trip = { main: shopName(main), second: shopName(second), moved: split.movedLineIds };
          settings.change((now) => setTrip(now, trip, Date.now()));
          onClose();
        }}
        onMap={pointOf(main) && pointOf(second) && (() => showOnMap(null))}
      />
    );
  }

  const product = (item: Item) => (
    <View key={item.id} style={styles.choose}>
      <Txt style={shared.label}>{itemText(item)}</Txt>
      <ProductLine
        products={products} item={item} match={findMatch(matches, item.name)}
        onChoose={(choice) => list.change((now) => setMatch(now, item.name, choice, Date.now()))}
      />
    </View>
  );
  const stopOf = ({ id }: Shop, { finalTotal, lines }: Divided['split']['main']) =>
    ({ id, total: finalTotal, contents: { there: lines.flatMap(({ lineId }) => items.get(lineId) ?? []), missing: [] } });
  const text = offer && best ? offerText(offer, best.basket.missing.length - nowhere.size) : null;
  const pair: Pair | null = divided && text !== null ? {
    stops: [stopOf(divided.main, divided.split.main), stopOf(divided.second, divided.split.second)], total: divided.split.main.finalTotal + divided.split.second.finalTotal, text,
  } : null;
  const openSplit = () => { if (offer) setInside({ split: offer.second.id }); };
  const map = onMap && canPlace;
  const [top, ...rest] = listed;
  const cheapest = Math.min(...full.map(({ total }) => total));
  const row = (one: ShopBasket) => (
    <ShopRow
      key={one.shop.id} basket={one} contents={contentsOf(one)} missing={one.missing.flatMap((id) => titleOf(items.get(id)))} cheapest={cheapest} sold={asked.length}
      now={shown!.now} onOpen={() => setInside({ shop: one.shop.id })}
    />
  );

  return (
    <View style={shared.screen}>
      <View style={[styles.head, { paddingTop: insets.top + 10 }]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button" accessibilityLabel={onBack ? 'לכל הסלים' : 'חזרה לרשימה'} onPress={onBack ?? onClose}
            style={({ pressed }) => [styles.arrow, pressed && { opacity: 0.6 }]}
          >
            <Icon name="back" />
          </Pressable>
          <View style={shared.what}>
            <Txt accessibilityRole="header" style={styles.heading}>איפה הסל מלא?</Txt>
            <Txt style={shared.hint}>{`${basketName(basket)}, ${countOf(basket.items.length)}`}</Txt>
          </View>
          {canPlace && (
            <View style={styles.views}>
              {[false, true].map((one) => (
                <Pressable
                  key={String(one)} accessibilityRole="button" aria-selected={map === one} onPress={() => { setOnMap(one); setRoute(false); }}
                  style={[styles.view, map === one && { backgroundColor: color.violet }]}
                >
                  <Txt style={[styles.viewText, map === one && { color: color.card }]}>{one ? 'מפה' : 'רשימה'}</Txt>
                </Pressable>
              ))}
            </View>
          )}
        </View>
        {all.length > 1 && (
          <View style={styles.chips}>
            {canPlace && <Chip label="הכי זול" selected={order === 'cheap'} onPress={() => void sortBy('cheap')} />}
            {canPlace && <Chip label="הכי קרוב" selected={order === 'near'} onPress={() => void sortBy('near')} />}
            {full.length > 0 && almost.length > 0 && <Chip label="רק מלאים" selected={onlyFull} onPress={() => setOnlyFull(!onlyFull)} />}
          </View>
        )}
        {wanted === 'near' && <Looking here={here} />}
      </View>

      {map ? (
        <CompareMap
          baskets={listed} contentsOf={contentsOf} here={here.at} chosen={chosen} onChoose={setChosen} onOpen={(id) => setInside({ shop: id })}
          pair={pair} route={route} onRoute={setRoute} onSplit={openSplit}
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[shared.page, { paddingTop: 4, paddingBottom: insets.bottom + (text ? 210 : 40) }]}>
          {basket.place !== null && (
            <Txt style={shared.hint}>{`אין לנו מחירים של ${basket.place}. כך עולה אותו סל בסופרים.`}</Txt>
          )}
          {working && <Txt accessibilityLiveRegion="polite" style={shared.hint}>{shown ? 'מעדכנים את התשובה…' : 'משווים מחירים…'}</Txt>}
          {failed && (
            <View style={shared.card}>
              <Txt accessibilityLiveRegion="polite">
                {shown ? 'לא הצלחנו לעדכן את המחירים. התשובה למטה היא מהבדיקה הקודמת.' : 'לא הצלחנו לקבל מחירים כרגע. כדאי לבדוק את החיבור ולנסות שוב.'}
              </Txt>
              <Button label="לנסות שוב" tone="pale" onPress={retry} />
            </View>
          )}
          {shown && !best && <View style={shared.card}><Txt>{whyNone(shown.answer, shown.lines.lines.length, shown.now)}</Txt></View>}

          {top && (
            <View style={styles.best}>
              <Pressable
                accessibilityRole="button" accessibilityLabel={`${why(top.full, order)}: ${shopName(top.shop)}, ${about(top.total)}. לפרטים`}
                onPress={() => setInside({ shop: top.shop.id })} style={({ pressed }) => [styles.hero, pressed && { opacity: 0.7 }]}
              >
                <Basket key={top.shop.id} {...contentsOf(top)} size={128} inside={color.card} drop />
                <View style={shared.what}>
                  <Txt style={[styles.why, !top.full && { color: '#5C5480' }]}>{why(top.full, order)}</Txt>
                  <Txt style={styles.shop}>{shopName(top.shop)}</Txt>
                  <Txt style={styles.total}>{about(top.total)}</Txt>
                  {top.meters !== null && <Txt style={styles.near}>{`${farText(top.meters)} ממך`}</Txt>}
                </View>
              </Pressable>
              {!top.full && <Txt style={shared.warning}>{`חסר: ${few(top.missing.flatMap((id) => titleOf(items.get(id))))}`}</Txt>}
              {unpriced > 0 && <Txt style={shared.warning}>{`לא כולל ${countOf(unpriced)} בלי מחיר. הפירוט למטה.`}</Txt>}
              <Txt style={styles.near}>
                {`${top.shop.address ? `${top.shop.address}. ` : ''}הערכה, לפי ${basis(top.shop, shown!.now)}.`}
              </Txt>
              {onShop && <View style={styles.go}><ShopHere key={top.shop.id} going={going} shop={top.shop} onShop={onShop} /></View>}
            </View>
          )}
          <Rows key={`full ${order}`} title="עוד סלים מלאים">{rest.filter((one) => one.full).map(row)}</Rows>
          <Rows key={`almost ${order}`} title={full.length ? 'כמעט מלאים' : 'עוד חנויות'}>{rest.filter((one) => !one.full).map(row)}</Rows>

          {shown && (
            <>
              <Unpriced answer={shown.answer} lines={shown.lines} names={names}>
                {shown.lines.unmatched.flatMap((id) => items.get(id) ?? []).map(product)}
              </Unpriced>
              {guessed.length > 0 && (
                <View style={shared.card}>
                  <Fold title={`${guessed.length === 1 ? 'מוצר אחד שניחשנו' : `${guessed.length} מוצרים שניחשנו`} לפי השם`}>{guessed.map(product)}</Fold>
                </View>
              )}
              {best && (
                <Txt style={shared.hint}>
                  {[
                    shown.answer.compared === 1 ? 'הושווה סניף אחד.' : `הושוו ${shown.answer.compared} סניפים.`,
                    here.at && canPlace ? 'המרחקים משוערים, בקו אוויר. מיקומי הסניפים: © OpenStreetMap contributors.' : '',
                    here.at && all.some(({ meters }) => meters === null) ? 'סניף בלי מרחק הוא סניף שלא מצאנו את מיקומו.' : '',
                  ].filter(Boolean).join(' ')}
                </Txt>
              )}
              <Old old={best ? shown.answer.old : []} />
            </>
          )}
          {own.away.length > 0 && (
            <View style={shared.card}>
              <Fold title="לא קונים שם"><AwayPlaces away={own.away} change={settings.change} /></Fold>
            </View>
          )}
        </ScrollView>
      )}

      {!map && offer && text && (
        <View style={[styles.floor, { bottom: insets.bottom + 14 }]} pointerEvents="box-none">
          {(small ?? (height < SHORT ? pairKey : null)) === pairKey
            ? <Pressable accessibilityRole="button" onPress={openSplit} style={styles.pill}><Txt style={styles.pillText}>{text}</Txt></Pressable>
            : <Bubble offer={offer} text={text} items={items} onOpen={openSplit} onSmall={() => setSmall(pairKey)} />}
        </View>
      )}
    </View>
  );
}

const NO_BASKETS: ReturnType<typeof shopBaskets> = { full: [], almost: [] };

function why(full: boolean, order: Order): string {
  if (order === 'near') return full ? 'הסל המלא הכי קרוב' : 'החנות הכי קרובה';
  return full ? 'הסל המלא הכי זול' : 'הסל הכי מלא שמצאנו';
}

/** `lacks`: how many things the first shop doesn't have and another one does. */
function offerText({ split }: Divided, lacks: number): string {
  const sold = new Set(split.single.lines.map(({ lineId }) => lineId));
  const extra = split.movedLineIds.filter((id) => !sold.has(id)).length;
  if (!extra) return `לפצל ולשלם ${about(savingOf(split))} פחות`;
  return extra === lacks ? 'לפצל ולקנות הכול' : `לפצל ולקנות עוד ${countOf(extra)}`;
}

const few = (names: string[], most = 3) =>
  names.slice(0, most).join(', ') + (names.length > most ? ` ועוד ${names.length - most}` : '');

/** The offer to divide the basket between two shops. */
function Bubble({ offer: { main, second, split }, text, items, onOpen, onSmall }: { offer: Divided; text: string; items: Map<string, Item>; onOpen: () => void; onSmall: () => void }) {
  const goods = (lines: { lineId: string }[]) => lines.flatMap(({ lineId }) => items.get(lineId) ?? []);
  return (
    <View style={styles.bubble}>
      <View style={styles.offer}>
        <View style={styles.two}>
          <Basket there={goods(split.main.lines)} size={50} tint="#A79BF5" inside={color.card} />
          <View style={styles.behind}><Basket there={goods(split.second.lines)} size={50} tint="#6DB1EA" inside={color.card} /></View>
        </View>
        <View style={shared.what}>
          <Txt style={styles.offerTitle}>{text}</Txt>
          <Txt style={styles.offerText}>
            {`${split.main.lines.length} ${inShop(shopName(main))}, ${split.second.lines.length} ${inShop(shopName(second))}`}
          </Txt>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="להקטין את ההצעה" onPress={onSmall} style={styles.close}><Icon name="close" tint="#DAD4F5" size={20} /></Pressable>
      </View>
      <Button label="מה קונים איפה" tone="plain" onPress={onOpen} style={{ backgroundColor: color.card }} textStyle={{ color: color.ink }} />
    </View>
  );
}

function Looking({ here: { state, find } }: { here: Here }) {
  if (state === 'looking') return <Txt accessibilityLiveRegion="polite" style={shared.hint}>מחפשים איפה אתם…</Txt>;
  if (state !== 'refused' && state !== 'failed') return null;
  const refused = state === 'refused';
  return (
    <View style={styles.looking}>
      <Txt accessibilityLiveRegion="polite" style={[shared.hint, shared.what]}>
        {refused ? 'בלי גישה למיקום אי אפשר למיין לפי מרחק.' : 'לא הצלחנו למצוא את המיקום.'}
      </Txt>
      {!refused && <Button label="לנסות שוב" tone="plain" onPress={() => void find()} />}
      {refused && Platform.OS !== 'web' && <Button label="להגדרות הטלפון" tone="plain" onPress={() => void Linking.openSettings()} />}
    </View>
  );
}

/** The first few, and the rest when they are asked for. */
function Rows({ title, children }: { title: string; children: ReactNode[] }) {
  const [most, setMost] = useState(FIRST_ROWS);
  if (!children.length) return null;
  const left = children.length - most;
  return (
    <View style={styles.section}>
      <Txt accessibilityRole="header" style={shared.group}>{title}</Txt>
      <View style={[shared.card, styles.rows]}>{children.slice(0, most)}</View>
      {left > 0 && <Button label={left === 1 ? 'עוד חנות אחת' : `עוד ${Math.min(left, FIRST_ROWS)} חנויות`} tone="pale" onPress={() => setMost(most + FIRST_ROWS)} />}
    </View>
  );
}

type RowProps = { basket: ShopBasket; contents: Contents; missing: string[]; cheapest: number; sold: number; now: string; onOpen: () => void };

function ShopRow({ basket: { shop, total, full, meters }, contents, missing, cheapest, sold, now, onOpen }: RowProps) {
  // Under half a shekel would be written as nothing.
  const more = total - cheapest;
  const note = !full ? sold - missing.length === 1 ? 'למוצר אחד' : `ל־${sold - missing.length} מוצרים` : more < 50 ? 'הכי זול' : `עוד ${about(more)}`;
  const place = [meters === null ? '' : `${farText(meters)} ממך`, shop.address].filter(Boolean).join('. ');
  const today = !shop.fromReceipts && shop.asOf.slice(0, 10) === now.slice(0, 10);
  return (
    <Pressable
      accessibilityRole="button" onPress={onOpen}
      accessibilityLabel={[shopName(shop), about(total), full ? 'סל מלא' : `חסר: ${missing.join(', ')}`, place].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.shopRow, shared.under, pressed && { opacity: 0.6 }]}
    >
      <Basket {...contents} size={74} tint={full ? color.violet : ALMOST} />
      <View style={shared.what}>
        <Txt style={shared.label}>{shopName(shop)}</Txt>
        {place !== '' && <Txt numberOfLines={1} style={styles.small}>{place}</Txt>}
        {!today && <Txt style={styles.small}>{`לפי ${basis(shop, now)}`}</Txt>}
        {!full && <Txt style={[styles.small, { color: color.danger }]}>{`חסר: ${few(missing)}`}</Txt>}
      </View>
      <View style={styles.end}>
        <Txt style={[styles.price, !full && { color: color.ink }]}>{about(total)}</Txt>
        <Txt style={styles.small}>{note}</Txt>
      </View>
    </Pressable>
  );
}

function whyNone({ compared, old }: Answer, lines: number, now: string): string {
  if (!lines) return 'עוד לא נבחרו מוצרים אמיתיים לפריטים שברשימה, ולכן אין מחירים להשוות.';
  if (compared) return 'המוצרים שנבחרו לא נמכרים באף אחד מהסניפים שהושוו.';
  if (!old.length) return 'כל הסניפים סומנו ״לא קונים שם״. אפשר להחזיר סניפים למטה.';
  const latest = old.map(({ asOf }) => asOf).sort().at(-1)!;
  return `המחירים האחרונים שיש לנו הם ${age(latest, now)}. זה ישן מדי בשביל להמליץ איפה לקנות.`;
}

type UnpricedProps = { answer: Answer; lines: Shown['lines']; names: (ids: string[]) => string; children: ReactNode[] };

/** What every total leaves out, and what it had to assume. */
function Unpriced({ answer: { best, soldNowhere }, lines, names, children }: UnpricedProps) {
  const nowhere = new Set(soldNowhere);
  const notes: [string, string][] = [
    ['בלי מחיר באף סניף שהושווה', best ? names(soldNowhere) : ''],
    ['נספר ביחידות או בקופסאות, וחושב לפי משקל ממוצע', names(lines.estimated.filter((id) => !nowhere.has(id)))],
    ['חושב לפי קילו אחד לכל יחידה ברשימה', names(lines.weightAssumed.filter((id) => !nowhere.has(id)))],
  ];
  const told = notes.filter(([, text]) => text);
  if (!told.length && !children.length) return null;
  return (
    <View style={shared.card}>
      {children.length > 0 && <Txt accessibilityRole="header" style={shared.group}>חסר להם מוצר</Txt>}
      {children}
      {told.map(([title, text]) => (
        <View key={title}>
          <Txt style={shared.label}>{title}</Txt>
          <Txt style={shared.hint}>{text}</Txt>
        </View>
      ))}
    </View>
  );
}

function Old({ old }: { old: Shop[] }) {
  if (!old.length) return null;
  const named = old.slice(0, MOST_NAMED).map(shopName).join(', ');
  return (
    <Txt style={shared.hint}>
      {`לא הושוו, כי המחירים שלהם בני יותר מיומיים: ${named}${old.length > MOST_NAMED ? ` ועוד ${old.length - MOST_NAMED}` : ''}.`}
    </Txt>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.title, fontSize: 30, lineHeight: 40 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, minHeight: 48 },
  name: { fontFamily: font.label, fontSize: 19, lineHeight: 26 },
  cost: { fontFamily: font.label, color: color.violet },
  basket: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14,
    borderStartWidth: 7, backgroundColor: color.card,
  },
  head: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 10, paddingHorizontal: 18, paddingBottom: 12 },
  arrow: { width: 44, height: 44, marginStart: -10, alignItems: 'center', justifyContent: 'center' },
  heading: { fontFamily: font.title, fontSize: 23, lineHeight: 30 },
  views: { flexDirection: 'row', padding: 3, borderRadius: 25, backgroundColor: color.violetPale },
  view: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22 },
  viewText: { fontFamily: font.label, fontSize: 16, color: '#4636BE' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  looking: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  best: { gap: 4, padding: 16, borderRadius: 26, backgroundColor: color.violetPale },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  why: { fontFamily: font.label, fontSize: 15, lineHeight: 20, color: '#2B6F3C' },
  shop: { fontFamily: font.title, fontSize: 21, lineHeight: 27 },
  total: { fontFamily: font.title, fontSize: 38, lineHeight: 47, color: color.violet },
  near: { fontSize: 15, lineHeight: 21, color: '#5C5480' },
  go: { marginTop: 10 },
  section: { gap: 8 },
  rows: { gap: 0, paddingVertical: 0, paddingHorizontal: 14 },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  small: { fontSize: 14.5, lineHeight: 20, color: color.muted },
  end: { alignItems: 'flex-end' },
  price: { fontFamily: font.title, fontSize: 21, lineHeight: 28, color: color.violet },
  choose: { gap: 2 },
  floor: { position: 'absolute', start: 12, end: 12, alignItems: 'flex-start' },
  bubble: { width: '100%', maxWidth: 540, alignSelf: 'center', gap: 10, padding: 14, borderRadius: 26, borderBottomEndRadius: 6, backgroundColor: color.ink },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  two: { flexDirection: 'row' },
  behind: { marginStart: -12, marginTop: 8 },
  offerTitle: { fontFamily: font.title, fontSize: 19, lineHeight: 25, color: color.card },
  offerText: { fontSize: 15, lineHeight: 20, color: '#DAD4F5' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', margin: -8 },
  pill: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 23, borderBottomEndRadius: 5, backgroundColor: color.ink },
  pillText: { fontFamily: font.label, color: color.card },
});
