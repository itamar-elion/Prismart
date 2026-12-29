import { amountOf, findMatch, together } from '@prismart/match';
import type { Choice } from '@prismart/match';
import * as Crypto from 'expo-crypto';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { itemText, valueText } from '../list/amounts.ts';
import { category, exampleShop, sameName } from '../list/categories.ts';
import { doubled, join, larger, unjoin } from '../list/doubles.ts';
import { boughtItems, groups, placeOf, shops as namedShops, unanswered } from '../list/groups.ts';
import type { Group } from '../list/groups.ts';
import { addItem, buy, editItem, removeItems, restoreItems, setMatch, setPlace, unbuy, view } from '../list/list.ts';
import type { Item } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import { toMatch } from '../match/products.ts';
import type { Products } from '../match/products.ts';
import { useQuestion } from '../match/useProducts.ts';
import type { Nearby } from '../nearby/useNearby.ts';
import type { HistoryStore } from '../runout/store.ts';
import type { Purchase } from '../runout/suggest.ts';
import { setTrip, settingsOf } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { placeBaskets, placeKey, sumOf } from '../shop/baskets.ts';
import type { BasketPrice } from '../shop/baskets.ts';
import { about, inShop, products as countOf, shopName } from '../shop/text.ts';
import { currentTrip } from '../shop/trip.ts';
import type { Ask } from '../shop/useAnswer.ts';
import { useBaskets, useGuesses } from '../shop/useBaskets.ts';
import { useTrip } from '../shop/useTrip.ts';
import type { OnTick } from '../trips/atHome.ts';
import { Button, Icon, Txt } from './basics.tsx';
import { Composer } from './Composer.tsx';
import { ItemRow } from './ItemRow.tsx';
import { PlacePicker } from './PlacePicker.tsx';
import { ProductLine, ProductQuestion } from './ProductPicker.tsx';
import { RunningOut } from './RunningOut.tsx';
import { SettingsButton } from './Settings.tsx';
import { Spectrum } from './Spectrum.tsx';
import { color, font, placeColor, SECOND } from './theme.ts';

const BAR_MS = 6000;
const NONE: Purchase[] = [];
const never = () => () => undefined;

type Props = {
  list: ListStore;
  /** null: no prices to choose from. */
  products?: Products | null;
  history: HistoryStore | null;
  nearby: Nearby | null;
  settings?: SettingsStore | null;
  notice?: string;
  onMenu?: () => void;
  onSettings?: () => void;
  /** Compares the prices of one basket, or of the one that is chosen there. */
  onWhere?: (basket?: string) => void;
  /** null: no account, and so no prices. */
  ask?: Ask | null;
  onTick?: OnTick | null;
};

export function ListScreen({
  list, products = null, history, nearby, settings = null, notice, onMenu, onSettings, onWhere, ask = null, onTick,
}: Props) {
  const { state, ready, status } = useSyncExternalStore(list.subscribe, list.get, list.get);
  const [open, setOpen] = useState<string | null>(null);
  const [bar, setBar] = useState<{ text: string; action: string; run: () => void } | null>(null);
  const [writing, setWriting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const pastOf = () => history?.get().purchases ?? NONE;
  const purchases = useSyncExternalStore(history?.subscribe ?? never, pastOf, pastOf);
  const insets = useSafeAreaInsets();
  const shown = view(state);
  const trip = currentTrip(useTrip(settings), shown);
  const which = useQuestion(products, toMatch(shown));
  const ownOf = () => settings?.get() ?? null;
  const own = useSyncExternalStore(settings?.subscribe ?? never, ownOf, ownOf);
  const baskets = placeBaskets(shown, trip);
  const costs = useBaskets(products && ask, baskets, shown.matches, useGuesses(products, shown), own && settingsOf(own.state));

  useEffect(() => {
    if (!bar) return;
    const timer = setTimeout(() => setBar(null), BAR_MS);
    return () => clearTimeout(timer);
  }, [bar]);

  if (!ready) return <View style={styles.screen} />;

  const byPlace = groups(shown, trip);
  const bought = boughtItems(shown);
  const shops = namedShops(shown.places);
  const question = unanswered(shown);
  const twice = doubled(shown.items);
  const tintOf = ({ place, second }: Group) => (second ? SECOND : placeColor(place, shops));
  const costOf = (group: Group) => costs?.get(placeKey(group.place, group.second));
  const whole = costs && sumOf(baskets.flatMap(({ key }) => costs.get(key) ?? []));
  const waiting = status === 'waiting' && state.queue.length > 0;

  const remove = (items: Item[]) => {
    list.change((now) => removeItems(now, items, Date.now()));
    setBar({
      text: items.length === 1 ? `נמחק: ${itemText(items[0]!)}` : `נמחקו ${items.length} מוצרים`,
      action: 'ביטול',
      run: () => list.change((now) => restoreItems(now, items, Date.now())),
    });
    setOpen(null);
  };
  const tick = (item: Item) => {
    setOpen(null);
    if (item.bought !== null) {
      setBar(null);
      onTick?.(item, null);
      list.change((now) => unbuy(now, item, Date.now(), Crypto.randomUUID()));
      return;
    }
    const at = Date.now();
    onTick?.(item, at);
    list.change((now) => buy(now, item, at));
    // The row leaves at once and the next one takes its place, so a slip of the finger is easy.
    setBar({
      text: `נקנה: ${itemText(item)}`,
      action: 'ביטול',
      run: () => {
        onTick?.(item, null);
        list.change((now) => unbuy(now, { ...item, bought: at }, Date.now(), Crypto.randomUUID()));
      },
    });
  };
  const add = (item: Pick<Item, 'name' | 'quantity' | 'category'>) => {
    const there = shown.items.find((other) => other.bought === null && sameName(other.name, item.name));
    if (!there) {
      list.change((now) => addItem(now, Crypto.randomUUID(), Date.now(), item));
      return true;
    }
    // Two people often write the same thing. Whether more is wanted is theirs to say.
    const both = together(there, item);
    const { title } = amountOf(there);
    setBar({
      text: `${title} כבר ברשימה`,
      action: `שינוי ל־${valueText(amountOf(both)).replace('×', '')}`,
      run: () => list.change((now) => editItem(now, there, Date.now(), both)),
    });
    return false;
  };
  const joinRows = (rows: Item[]) => {
    list.change((now) => join(now, rows, Date.now()));
    setBar({
      text: `נשאר ברשימה: ${itemText(larger(rows))}`,
      action: 'ביטול',
      run: () => list.change((now) => unjoin(now, rows, Date.now())),
    });
    setOpen(null);
  };
  const match = (item: Item, choice: Choice | null) => {
    list.change((now) => setMatch(now, item.name, choice, Date.now()));
    if (choice) setBar({ text: `${amountOf(item, choice).title}: ${choice.label}`, action: 'שינוי', run: () => setOpen(item.id) });
  };
  /** A choice says nothing about what is bought at a shop of its own. */
  const matchOf = (item: Item) => (placeOf(shown.places, item.category) === null ? findMatch(shown.matches, item.name) : undefined);
  const row = (item: Item, tint: string) => (
    <ItemRow
      key={item.id} item={item} tint={tint} place={placeOf(shown.places, item.category)} shops={shops} nearby={nearby}
      open={open === item.id} onToggle={() => setOpen(open === item.id ? null : item.id)}
      choice={products ? matchOf(item)?.choice : undefined}
      product={products && placeOf(shown.places, item.category) === null && (
        <ProductLine
          products={products} item={item} match={findMatch(shown.matches, item.name)} onChoose={(choice) => match(item, choice)}
        />
      )}
      onTick={() => tick(item)}
      onEdit={(fields) => list.change((now) => editItem(now, item, Date.now(), fields))}
      onPlace={(place) => list.change((now) => setPlace(now, item.category, place, Date.now()))}
      onRemove={() => remove([item])}
    />
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      {/* The keyboard's space is padding, which the bar below would ignore if it were placed against the outer view. */}
      <View style={styles.above}>
        <ScrollView
          keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 90 }]}
        >
          <View style={styles.header}>
            <Txt accessibilityRole="header" style={styles.title}>רשימת הקניות</Txt>
            <View style={styles.buttons}>
              {onSettings && <SettingsButton onPress={onSettings} />}
              {onMenu && (
                <Pressable accessibilityRole="button" accessibilityLabel="שיתוף וחשבון" onPress={onMenu} style={styles.menu}>
                  <Icon name="people" />
                </Pressable>
              )}
            </View>
          </View>
          {notice && <Txt style={styles.notice}>{notice}</Txt>}

          <View style={styles.top}>
            <Composer
              known={shown.items} purchases={purchases}
              onAdd={add} onWriting={setWriting}
            />
          </View>
          <Spectrum
            parts={byPlace.map((group) => ({ color: tintOf(group), count: group.items.length }))}
          />

          <View style={styles.body}>
            {waiting && (
              <Txt accessibilityLiveRegion="polite" style={styles.waiting}>
                אין חיבור כרגע. השינויים נשמרו בטלפון ויישלחו כשהחיבור יחזור.
              </Txt>
            )}
            {/* While the keyboard is up there is little room, and the person is busy writing. */}
            {question && !writing && (
              <View style={styles.question}>
                <Txt style={styles.questionText}>{`איפה קונים אצלכם ${category(question).name}?`}</Txt>
                <PlacePicker
                  key={question} category={question} shops={shops} nearby={nearby} example={exampleShop(question)}
                  onChoose={(place) => list.change((now) => setPlace(now, question, place, Date.now()))}
                />
              </View>
            )}
            {twice && !writing && (
              <View style={styles.twice}>
                <Txt style={styles.shrink}>{`${amountOf(twice[0]!).title} מופיע ברשימה יותר מפעם אחת.`}</Txt>
                <Button label="לאחד" tone="plain" accessibilityLabel={`לאחד: ${amountOf(twice[0]!).title}`} style={styles.clear} onPress={() => joinRows(twice)} />
              </View>
            )}
            {which && !question && !writing && (
              <ProductQuestion
                key={which.item.id} question={which} open={choosing} onOpen={setChoosing} onChoose={(choice) => match(which.item, choice)}
              />
            )}
            {history && !writing && (
              <RunningOut list={list} history={history} open={shown.items} most={question || (which && choosing) ? 1 : 3} onBar={setBar} />
            )}
            {byPlace.length === 0 && (
              <Txt style={styles.empty}>
                {bought.length ? 'הכול נקנה.' : 'הרשימה ריקה. כותבים למעלה מה חסר, גם כמה מוצרים יחד עם פסיקים ביניהם.'}
              </Txt>
            )}
            {onWhere && products && byPlace.length > 0 && <Planned whole={whole} stops={byPlace.length} onWhere={() => onWhere()} />}
            {byPlace.map((group) => (
              <Section
                key={`${group.place ?? ''}|${group.second ?? ''}`} title={group.branch ?? group.place ?? 'סופר'} count={group.items.length}
                tint={tintOf(group)} cost={costOf(group)} place={group.place} split={group.branch !== undefined}
                onCost={onWhere && (() => onWhere(placeKey(group.place)))}
                action={group.second && settings && (
                  <Button
                    label="ביטול הפיצול" tone="plain" style={styles.clear}
                    onPress={() => settings.change((now) => setTrip(now, null, Date.now()))}
                  />
                )}
              >
                {group.items.map((item) => row(item, tintOf(group)))}
              </Section>
            ))}
            {bought.length > 0 && (
              <View>
                <View style={styles.heading}>
                  <Txt accessibilityRole="header" style={[styles.headingText, { color: color.muted }]}>נקנה</Txt>
                  <Button label="ניקוי" tone="plain" style={styles.clear} accessibilityLabel="ניקוי מה שנקנה" onPress={() => remove(bought)} />
                </View>
                {bought.map((item) => row(item, color.muted))}
              </View>
            )}
          </View>
        </ScrollView>

        {bar && (
          <View style={[styles.undo, { bottom: insets.bottom + 16 }]} accessibilityLiveRegion="polite">
            <Txt numberOfLines={1} style={styles.undoText}>
              {bar.text}
            </Txt>
            <Button
              label={bar.action} tone="plain" textStyle={{ color: '#FFC27A' }}
              onPress={() => { bar.run(); setBar(null); }}
            />
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/** What everything on the list should cost, and the way to compare. */
function Planned({ whole, stops, onWhere }: { whole: Omit<BasketPrice, 'shop'> | null; stops: number; onWhere: () => void }) {
  const total = whole?.total ?? null;
  return (
    <View style={styles.planned}>
      {total !== null && (
        <View style={styles.sum}>
          <Txt style={styles.sumTitle}>{stops > 1 ? `מתוכנן ל־${stops} הקניות הקרובות` : 'מתוכנן לקנייה הקרובה'}</Txt>
          <Txt style={styles.sumTotal}>{`בערך ${about(total)}`}</Txt>
          {whole!.uncounted > 0 && <Txt style={styles.sumNote}>{`לא כולל ${countOf(whole!.uncounted)} בלי מחיר`}</Txt>}
        </View>
      )}
      <Button label="השוואת מחירים" onPress={onWhere} style={total === null && styles.wide} />
    </View>
  );
}

type SectionProps = {
  title: string; count: number; tint: string; cost: BasketPrice | undefined; place: string | null; split: boolean; onCost?: () => void;
  action?: ReactNode; children: ReactNode;
};

function Section({ title, count, tint, cost, place, split, onCost, action, children }: SectionProps) {
  const total = cost?.total ?? null;
  const basis = [
    // The name of a stop is already the title.
    split ? '' : place === null ? cost?.shop ? `המחיר ${inShop(shopName(cost.shop))}` : '' : 'הערכה לפי מחירי הסופר',
    cost?.uncounted ? `לא כולל ${countOf(cost.uncounted)} בלי מחיר` : '',
  ].filter(Boolean).join('. ');
  return (
    <View>
      <View style={styles.heading}>
        <Txt accessibilityRole="header" style={[styles.headingText, styles.shrink]}>{title}</Txt>
        <Txt style={styles.count}>{count}</Txt>
        {total !== null && (
          <Pressable
            accessibilityRole="button" accessibilityLabel={`${title}: בערך ${about(total)}. להשוואת מחירים`} disabled={!onCost} hitSlop={4}
            onPress={onCost} style={({ pressed }) => [styles.cost, pressed && { opacity: 0.6 }]}
          >
            <Txt style={styles.costText}>{`בערך ${about(total)}`}</Txt>
            <Icon name="forward" size={16} />
          </Pressable>
        )}
      </View>
      {total !== null && basis !== '' && <Txt style={styles.basis}>{basis}</Txt>}
      {action}
      <View style={[styles.card, { borderStartColor: tint }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  above: { flex: 1 },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: 18 },
  title: { fontFamily: font.title, fontSize: 30, lineHeight: 40 },
  buttons: { flexDirection: 'row', gap: 8 },
  menu: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: color.violetPale },
  notice: { paddingHorizontal: 18, fontSize: 15, lineHeight: 21, color: color.muted },
  top: { paddingHorizontal: 18, paddingTop: 12 },
  body: { gap: 20, paddingHorizontal: 18, paddingTop: 16 },
  waiting: { fontSize: 15, lineHeight: 21, color: color.muted },
  question: { gap: 12, padding: 16, borderRadius: 18, backgroundColor: color.violetPale },
  twice: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  questionText: { fontFamily: font.label, fontSize: 18 },
  empty: { color: color.muted, paddingTop: 4 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  headingText: { fontFamily: font.title, fontSize: 21, lineHeight: 28 },
  shrink: { flexShrink: 1 },
  count: { fontFamily: font.label, color: color.muted },
  cost: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 40, marginStart: 'auto' },
  costText: { fontFamily: font.label, fontSize: 18, color: color.violet },
  basis: { fontSize: 15, lineHeight: 20, color: color.muted, paddingBottom: 8 },
  planned: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: color.violetPale },
  sum: { flexGrow: 1, flexShrink: 1, minWidth: 150 },
  sumTitle: { fontSize: 15, lineHeight: 20 },
  sumTotal: { fontFamily: font.title, fontSize: 26, lineHeight: 34, color: color.violet },
  sumNote: { fontSize: 14, lineHeight: 19, color: color.muted },
  wide: { flex: 1 },
  card: { backgroundColor: color.card, borderStartWidth: 7, borderRadius: 14, paddingVertical: 4 },
  clear: { minHeight: 40, marginStart: 'auto', paddingHorizontal: 8 },
  undo: {
    position: 'absolute', start: 18, end: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: color.ink, borderRadius: 26, paddingStart: 20,
  },
  undoText: { flex: 1, color: color.card },
});
