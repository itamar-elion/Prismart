import { findMatch } from '@prismart/match';
import type { Choice } from '@prismart/match';
import * as Crypto from 'expo-crypto';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shownItem } from '../list/amounts.ts';
import { category } from '../list/categories.ts';
import { addItem, buy, removeItems, restoreItems, setMatch, unbuy, view } from '../list/list.ts';
import type { Item } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import { settingsOf } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { about, exact, products } from '../shop/text.ts';
import { currentTrip } from '../shop/trip.ts';
import type { Ask } from '../shop/useAnswer.ts';
import type { Reader } from '../trips/reader.ts';
import { aisleOrder, aisles, asItems, toBuy, toLine } from '../trips/shopping.ts';
import type { Row } from '../trips/shopping.ts';
import {
  closeForgotten, deleteTrip, finishedTrips, finishTrip, FORGOTTEN_MS, goTo, isRecorded, openTrip, putLine, removeLine, reopenTrip,
  tripById,
} from '../trips/trips.ts';
import type { AnyTrip, Expected, TripShop } from '../trips/trips.ts';
import type { Branch } from '../trips/useBranches.ts';
import { usePricing } from '../trips/usePricing.ts';
import type { TripsStore } from '../trips/useTrips.ts';
import { Button, Icon, Txt } from './basics.tsx';
import { LastMinute } from './LastMinute.tsx';
import type { Draft } from './LastMinute.tsx';
import { ShopPicker } from './ShopPicker.tsx';
import { color, font } from './theme.ts';
import { TripSummary } from './TripSummary.tsx';

/** For so long the last trip is offered again, to add to it or to scan its receipt. */
const RECENT_MS = 2 * 24 * 60 * 60 * 1000;

/** A trip that was forgotten is closed too, but nobody waits for its summary. */
const JUST_NOW_MS = 10 * 60 * 1000;

export type ShoppingProps = {
  list: ListStore;
  trips: TripsStore;
  settings: SettingsStore;
  branches: Branch[];
  /** null: no account, and so no prices. */
  ask: Ask | null;
  reader: Reader | null;
  /** The ended trip that is being looked at. */
  summary: string | null;
  onSummary: (id: string | null) => void;
  onPast: () => void;
  onReceipt: (() => void) | null;
  /** Back to the list. */
  onDone: () => void;
};

type Stores = Pick<ShoppingProps, 'list' | 'trips'>;

/** Something that was bought without being on the list goes through it, because that is where purchases are learned from. */
function takeExtra({ list, trips }: Stores, trip: AnyTrip, item: Pick<Item, 'name' | 'quantity' | 'category'>) {
  const id = Crypto.randomUUID();
  const at = Date.now();
  list.change((now) => addItem(now, id, at, item));
  const added = view(list.get().state).items.find((one) => one.id === id);
  if (!added) return;
  list.change((now) => buy(now, added, at));
  trips.change((now) => putLine(now, trip.id, toLine(added, at), at));
  if (trip.finishedAt !== null) clearBought({ list }, [id]);
}

function clearBought({ list }: Pick<Stores, 'list'>, ids: string[]) {
  const gone = new Set(ids);
  list.change((now) => removeItems(now, view(now).items.filter((item) => gone.has(item.id) && item.bought !== null), Date.now()));
}

/** Choosing a shop, shopping in it, and what is left to do afterwards. */
export function ShoppingScreen({ list, trips, settings, branches, ask, reader, summary, onSummary, onPast, onReceipt, onDone }: ShoppingProps) {
  const { state, ready } = useSyncExternalStore(list.subscribe, list.get, list.get);
  const kept = useSyncExternalStore(trips.subscribe, trips.get, trips.get);
  const own = settingsOf(useSyncExternalStore(settings.subscribe, settings.get, settings.get).state);
  const [moving, setMoving] = useState(false);
  const [text, onText] = useState('');
  const draft = { text, onText };
  const going = openTrip(kept.state)?.id ?? null;
  const was = useRef<string | null>(null);
  // Someone else ended the trip: what is left to do is the same as for whoever ended it.
  useLayoutEffect(() => {
    const ended = going === null && was.current !== null ? tripById(trips.get().state, was.current)?.finishedAt : null;
    if (ended && Date.now() - ended < JUST_NOW_MS) onSummary(was.current);
    was.current = going;
  }, [going, trips, onSummary]);

  useEffect(() => {
    if (!kept.ready) return;
    const forgotten = openTrip(trips.get().state);
    trips.change((now) => closeForgotten(now, Date.now()));
    if (forgotten && tripById(trips.get().state, forgotten.id)?.finishedAt) clearBought({ list }, forgotten.lines.map(({ id }) => id));
  }, [kept.ready, trips, list]);

  if (!ready || !kept.ready) return <View style={styles.screen} />;
  const snapshot = view(state);
  const split = currentTrip(own.trip, snapshot);
  const past = finishedTrips(kept.state);
  const open = openTrip(kept.state);
  const ended = summary ? tripById(kept.state, summary) : null;

  if (ended?.finishedAt) {
    const reopen = () => {
      const back = asItems(ended);
      list.change((now) => restoreItems(now, back, Date.now()));
      trips.change((now) => reopenTrip(now, ended.id, Date.now()));
      onSummary(null);
    };
    return (
      <TripSummary
        trip={ended} draft={draft} snapshot={snapshot} settings={own} ask={ask} reader={reader} change={trips.change}
        onMatch={(name, choice) => list.change((now) => setMatch(now, name, choice, Date.now()))}
        onExtra={(item) => takeExtra({ list, trips }, ended, item)}
        onReopen={!open && Date.now() - ended.finishedAt < FORGOTTEN_MS ? reopen : null}
        onDone={() => { onSummary(null); onDone(); }}
      />
    );
  }

  if (!open || moving) {
    const last = open ? undefined : past.find((trip) => !isRecorded(trip) && Date.now() - trip.finishedAt < RECENT_MS);
    return (
      <ShopPicker
        snapshot={snapshot} split={split} trips={past} branches={branches} away={own.away}
        last={last ? {
          title: `הקנייה האחרונה: ${last.shop.name}`,
          details: [products(last.lines.length), last.total === null ? '' : about(last.total)].filter(Boolean).join(', '),
          onOpen: () => onSummary(last.id),
        } : null}
        onPast={open ? null : onPast} onReceipt={open ? null : onReceipt}
        onChoose={(shop) => {
          trips.change((now) => goTo(now, Crypto.randomUUID(), shop, Date.now()));
          setMoving(false);
        }}
      />
    );
  }

  // Another phone's tick may arrive before the list says that the item was bought.
  const ticked = new Set(open.lines.map(({ id }) => id));
  const left = toBuy(snapshot, split, open.shop);
  const [here, elsewhere] = [left.here, left.elsewhere].map((all) => all.filter(({ id }) => !ticked.has(id))) as [Item[], Item[]];
  const items = new Map(snapshot.items.map((item) => [item.id, item]));

  const finish = () => {
    const now = openTrip(trips.get().state);
    if (!now) return;
    if (!now.lines.length) return trips.change((all) => deleteTrip(all, now.id, Date.now()));
    trips.change((all) => finishTrip(all, now.id, Date.now()));
    clearBought({ list }, now.lines.map(({ id }) => id));
    onSummary(now.id);
  };
  const tick = (row: Row) => {
    const at = Date.now();
    const item = items.get(row.id);
    if (row.ticked) {
      trips.change((now) => removeLine(now, open.id, row.id, at));
      if (item) list.change((now) => unbuy(now, item, at, Crypto.randomUUID()));
      // Someone cleared it from the list in the meantime.
      else list.change((now) => restoreItems(now, asItems({ ...open, lines: [row.ticked!] }).map((one) => ({ ...one, bought: null })), at));
      return;
    }
    if (!item) return;
    list.change((now) => buy(now, item, at));
    trips.change((now) => putLine(now, open.id, toLine(row, at), at));
  };

  return (
    <InShop
      key={open.id} trip={open} draft={draft} here={here} elsewhere={elsewhere} known={snapshot.items}
      order={aisleOrder(past, open.shop)} matches={snapshot.matches} ask={ask} settings={own}
      onTick={tick} onFinish={finish}
      onAll={() => { AccessibilityInfo.announceForAccessibility('הכול נקנה, הקנייה הסתיימה'); finish(); }} onMove={() => setMoving(true)}
      onExtra={(item) => takeExtra({ list, trips }, open, item)}
      onCancel={() => trips.change((now) => deleteTrip(now, open.id, Date.now()))}
    />
  );
}

type InShopProps = {
  trip: AnyTrip; draft: Draft; here: Item[]; elsewhere: Item[]; known: Item[]; order: string[];
  matches: ReturnType<typeof view>['matches']; ask: Ask | null; settings: ReturnType<typeof settingsOf>;
  onTick: (row: Row) => void; onFinish: () => void; onAll: () => void; onMove: () => void; onCancel: () => void;
  onExtra: (item: Pick<Item, 'name' | 'quantity' | 'category'>) => void;
};

function InShop({ trip, draft, here, elsewhere, known, order, matches, ask, settings, onTick, onFinish, onAll, onMove, onCancel, onExtra }: InShopProps) {
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const [others, setOthers] = useState(false);
  const created = new Map(known.map((item) => [item.id, item.created]));
  const shown = aisles(here, trip.lines, order, created);
  const price = usePricing(ask, trip.shop, [...here, ...trip.lines], matches, settings);
  const expected = price([...here, ...trip.lines])?.lines;
  const basket = price(trip.lines);
  const all = here.length + trip.lines.length;
  // The last tick ends the trip, whoever made it: when two people tick the last two, neither phone sees the last one alone.
  const left = useRef<{ shop: string; ticked: number } | null>(null);
  useEffect(() => {
    if (here.length) left.current = { shop: trip.shop.name, ticked: trip.lines.length };
    else if (left.current?.shop === trip.shop.name && trip.lines.length > left.current.ticked) {
      left.current = null;
      onAll();
    }
  }, [here.length, trip.shop.name, trip.lines.length]);
  const line = (row: Row) => (
    <ShopRow
      key={row.id} row={row} expected={expected?.get(row.id) ?? null}
      choice={findMatch(matches, row.name)?.choice ?? null} onTick={() => onTick(row)}
    />
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 10 }]}
      >
        <View style={styles.header}>
          <Txt accessibilityRole="header" numberOfLines={2} style={styles.title}>{trip.shop.name}</Txt>
          <Button label={more ? 'סגירה' : 'שינוי'} tone="plain" aria-expanded={more} accessibilityLabel="שינוי או ביטול של הקנייה" style={styles.link} onPress={() => setMore(!more)} />
        </View>
        {more && (
          <View style={styles.more}>
            <Button label="לעבור לחנות אחרת" tone="pale" onPress={onMove} />
            <Button label="ביטול הקנייה" tone="plain" textStyle={{ color: color.danger }} onPress={onCancel} />
            <Txt style={styles.hint}>ביטול לא מוחק כלום מהרשימה. מה שסומן נשאר מסומן.</Txt>
          </View>
        )}

        {all === 0 && <Txt style={styles.hint}>אין ברשימה מוצרים לחנות הזאת. מה שלוקחים אפשר להוסיף כאן למטה.</Txt>}
        {shown.map(({ category: key, rows }) => (
          <View key={key}>
            <View style={styles.aisle}>
              <Txt accessibilityRole="header" style={styles.aisleName}>{category(key).name}</Txt>
              {rows.every(({ ticked }) => ticked) && <Icon name="check" tint={color.leaf} size={20} />}
            </View>
            <View style={styles.card}>{rows.map(line)}</View>
          </View>
        ))}

        <LastMinute {...draft} known={known} onAdd={onExtra} />

        {elsewhere.length > 0 && (
          <View>
            <Pressable accessibilityRole="button" aria-expanded={others} onPress={() => setOthers(!others)} style={styles.fold}>
              <Txt style={styles.foldText}>{`לקנות במקום אחר: ${products(elsewhere.length)}`}</Txt>
              <Icon name={others ? 'up' : 'down'} tint={color.muted} size={18} />
            </Pressable>
            {others && (
              <View style={styles.card}>
                {elsewhere.map(({ id, name, quantity, category }) => line({ id, name, quantity, category, ticked: null }))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.sum} accessibilityLiveRegion="polite">
          <Txt style={styles.count}>{`${trip.lines.length} מתוך ${all} בעגלה`}</Txt>
          {basket && basket.lines.size > 0 && <Txt style={styles.hint}>{`בערך ${about(basket.total)}`}</Txt>}
        </View>
        <Button label="סיום הקנייה" disabled={!trip.lines.length} onPress={onFinish} />
      </View>
    </KeyboardAvoidingView>
  );
}

type ShopRowProps = { row: Row; expected: Expected | null; choice: Choice | null; onTick: () => void };

/** The whole row ticks: in a shop there is one free hand, and nothing here to edit. */
function ShopRow({ row, expected, choice, onTick }: ShopRowProps) {
  const { ticked } = row;
  const { title, amount, note } = shownItem(row, choice);
  const product = expected?.product ?? choice?.label;
  const details = [note, product === title ? null : product, expected?.promo ? 'במבצע' : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="checkbox" aria-checked={ticked !== null}
      accessibilityLabel={[title, amount.replace('×', 'כמות '), details].filter(Boolean).join(', ')}
      onPress={onTick} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <View style={[styles.box, ticked && styles.boxOn]}>{ticked && <Icon name="check" tint={color.card} size={20} />}</View>
      <View style={styles.what}>
        <Txt style={[styles.name, ticked && styles.done]}>{title}</Txt>
        {details !== '' && !ticked && <Txt numberOfLines={1} style={styles.hint}>{details}</Txt>}
      </View>
      {amount !== '' && <Txt style={styles.amount}>{amount}</Txt>}
      {expected && <Txt style={[styles.price, ticked && { color: color.muted }]}>{exact(expected.price)}</Txt>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 16, paddingHorizontal: 18, paddingBottom: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 48 },
  title: { flex: 1, minWidth: 0, fontFamily: font.title, fontSize: 26, lineHeight: 35 },
  link: { paddingHorizontal: 4 },
  more: { gap: 6, padding: 14, borderRadius: 18, backgroundColor: color.card },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  aisle: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
  aisleName: { fontFamily: font.title, fontSize: 19, lineHeight: 26 },
  card: { backgroundColor: color.card, borderRadius: 16, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 8 },
  box: { width: 32, height: 32, borderRadius: 16, borderWidth: 2.5, borderColor: color.violet, alignItems: 'center', justifyContent: 'center' },
  boxOn: { borderColor: color.leaf, backgroundColor: color.leaf },
  what: { flex: 1, minWidth: 0 },
  name: { fontSize: 19, lineHeight: 26 },
  done: { color: color.muted, textDecorationLine: 'line-through' },
  amount: { fontFamily: font.label, fontSize: 19, color: color.violet },
  price: { fontFamily: font.label, fontSize: 16 },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  foldText: { flex: 1, fontFamily: font.label },
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 18, paddingVertical: 10,
    borderTopWidth: 1.5, borderColor: color.line, backgroundColor: color.card,
  },
  sum: { flex: 1, minWidth: 0 },
  count: { fontFamily: font.label },
});
