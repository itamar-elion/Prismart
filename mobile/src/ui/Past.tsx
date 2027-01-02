import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { monthOf } from '../budget/budget.ts';
import { category } from '../list/categories.ts';
import type { Snapshot } from '../list/list.ts';
import { products } from '../shop/text.ts';
import { dayText, lacksLines } from '../trips/purchase.ts';
import type { Reader } from '../trips/reader.ts';
import { aisleOrder } from '../trips/shopping.ts';
import { isRecorded } from '../trips/trips.ts';
import type { Trip, TripLine } from '../trips/trips.ts';
import type { TripsStore } from '../trips/useTrips.ts';
import { Button, Icon, Txt } from './basics.tsx';
import { lineText, monthName, priceText, Source, weekday } from './paid.tsx';
import { FixTrip } from './PaidForms.tsx';
import { Receipt } from './Receipt.tsx';
import { color, font } from './theme.ts';
import type { TripSummaryProps } from './TripSummary.tsx';

/** A screen above a tab, with a way back. */
export function Sheet({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'ios'} style={styles.screen}>
      <ScrollView
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40 }]}
      >
        <View style={styles.head}>
          <Pressable accessibilityRole="button" accessibilityLabel="חזרה" onPress={onBack} style={({ pressed }) => [styles.back, pressed && { opacity: 0.4 }]}>
            <Icon name="back" />
          </Pressable>
          <Txt accessibilityRole="header" style={styles.title}>{title}</Txt>
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type PastProps = { trips: Trip[]; onOpen: (id: string) => void; onReceipt: (() => void) | null; onBack: () => void };

/** Every purchase that is kept, the latest first. */
export function PastScreen({ trips, onOpen, onReceipt, onBack }: PastProps) {
  const months = new Map<string, Trip[]>();
  for (const trip of trips) months.set(monthOf(trip.finishedAt), [...(months.get(monthOf(trip.finishedAt)) ?? []), trip]);
  return (
    <Sheet title="קניות קודמות" onBack={onBack}>
      {onReceipt && <Button label="הוספת קנייה מקבלה" onPress={onReceipt} />}
      {trips.length === 0 && (
        <Txt style={styles.hint}>
          {`כאן יופיעו הקניות שתסיימו באפליקציה${onReceipt ? ', וגם קניות שתוסיפו מקבלה' : ''}.`}
        </Txt>
      )}
      {[...months].map(([key, own]) => (
        <View key={key} style={styles.group}>
          <Txt accessibilityRole="header" style={styles.groupTitle}>{`${monthName(key)} ${key.slice(0, 4)}`}</Txt>
          <View style={styles.card}>
            {own.map(({ id, shop, finishedAt, lines, total, totalFrom }) => (
              <Pressable key={id} accessibilityRole="button" onPress={() => onOpen(id)} style={({ pressed }) => [styles.trip, pressed && { opacity: 0.5 }]}>
                <View style={styles.grow}>
                  <Txt style={styles.label}>{shop.name}</Txt>
                  <Txt style={styles.hint}>{`${weekday(finishedAt)}, ${shortDay(finishedAt)}${lines.length ? `, ${products(lines.length)}` : ''}`}</Txt>
                </View>
                <View style={styles.end}>
                  <Txt style={styles.label}>{priceText(total, totalFrom)}</Txt>
                  {total !== null && <Source from={totalFrom} />}
                </View>
                <Icon name="forward" tint={color.muted} size={18} />
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </Sheet>
  );
}

const shortDay = (at: number) => dayText(at).replace(/\.\d{4}$/, '');

type PastTripProps = Pick<TripSummaryProps, 'onMatch'> & {
  /** undefined: it was deleted, here or on another phone. */
  trip: Trip | undefined;
  trips: Trip[];
  snapshot: Snapshot;
  change: TripsStore['change'];
  reader: Reader | null;
  onReceipt: (() => void) | null;
  onBack: () => void;
};

/** One purchase: what was bought and for how much. */
export function PastTrip({ trip, trips, snapshot, change, reader, onMatch, onReceipt, onBack }: PastTripProps) {
  const back = useRef(onBack);
  back.current = onBack;
  const gone = trip === undefined;
  useEffect(() => { if (gone) back.current(); }, [gone]);
  if (!trip) return null;
  const { shop, finishedAt, total, totalFrom, lines } = trip;
  const byCategory = new Map<string, TripLine[]>();
  for (const line of lines) byCategory.set(line.category, [...(byCategory.get(line.category) ?? []), line]);
  const order = aisleOrder(trips, shop);
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return (
    <Sheet title={shop.name} onBack={onBack}>
      <View style={styles.sum}>
        <Txt style={styles.hint}>{`${weekday(finishedAt)}, ${dayText(finishedAt)}${lines.length ? `, ${products(lines.length)}` : ''}`}</Txt>
        <Txt style={styles.total}>{priceText(total, totalFrom)}</Txt>
        {total !== null && <Source from={totalFrom} />}
        <FixTrip key={total} trip={trip} change={change} />
      </View>

      {[...byCategory].sort(([a], [b]) => rank(a) - rank(b)).map(([key, own]) => (
        <View key={key} style={styles.group}>
          <Txt accessibilityRole="header" style={styles.groupTitle}>{category(key).name}</Txt>
          <View style={styles.card}>
            {own.map((line) => (
              <View key={line.id} style={styles.line}>
                <View style={styles.grow}>
                  <Txt>{lineText(line)}</Txt>
                  {line.printed && !lineText(line).startsWith(line.printed) && <Txt style={styles.hint}>{line.printed}</Txt>}
                </View>
                <Txt style={[styles.label, line.priceFrom === 'estimate' && { color: color.muted }]}>{priceText(line.price, line.priceFrom)}</Txt>
              </View>
            ))}
          </View>
        </View>
      ))}

      {lines.length === 0 && <Txt style={styles.hint}>אין פירוט של מוצרים.</Txt>}
      {lacksLines(trip) && onReceipt && <Button label="הוספת המוצרים מהקבלה" tone="pale" onPress={onReceipt} />}
      {/* One that came from its receipt has nothing to compare it with. */}
      {!isRecorded(trip) && <Receipt trip={trip} reader={reader} matches={snapshot.matches} change={change} onMatch={onMatch} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 18, paddingHorizontal: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, marginStart: -12 },
  back: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, fontFamily: font.title, fontSize: 26, lineHeight: 36 },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  label: { fontFamily: font.label },
  group: { gap: 6 },
  groupTitle: { fontFamily: font.title, fontSize: 19, lineHeight: 26 },
  card: { paddingVertical: 4, borderRadius: 18, backgroundColor: color.card },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  grow: { flex: 1, minWidth: 0 },
  end: { alignItems: 'flex-end' },
  sum: { gap: 2, padding: 16, borderRadius: 18, backgroundColor: color.violetPale },
  total: { fontFamily: font.title, fontSize: 32, lineHeight: 42, color: color.violet },
});
