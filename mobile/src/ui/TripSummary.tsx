import type { Choice } from '@prismart/match';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Item, Snapshot } from '../list/list.ts';
import type { Settings } from '../settings/settings.ts';
import { exact, products } from '../shop/text.ts';
import type { Ask } from '../shop/useAnswer.ts';
import type { Reader } from '../trips/reader.ts';
import { answerGap, applyReading } from '../trips/receipt.ts';
import { isExtra, setEstimate, setPaidTotal } from '../trips/trips.ts';
import type { AnyTrip } from '../trips/trips.ts';
import { usePricing } from '../trips/usePricing.ts';
import type { TripsStore } from '../trips/useTrips.ts';
import { Button, Field, Icon, Txt } from './basics.tsx';
import { LastMinute } from './LastMinute.tsx';
import { Receipt } from './Receipt.tsx';
import { color, font } from './theme.ts';

type Props = {
  trip: AnyTrip;
  snapshot: Snapshot;
  settings: Settings;
  ask: Ask | null;
  change: TripsStore['change'];
  onExtra: (item: Pick<Item, 'name' | 'quantity' | 'category'>) => void;
  /** null: too late, or another trip is going on. */
  onReopen: (() => void) | null;
  onDone: () => void;
  reader: Reader | null;
  /** What a name on the list means from now on. */
  onMatch: (name: string, choice: Choice) => void;
};

/** After the last item: what was forgotten, and what it really cost. The trip is already saved, so nothing here is a must. */
export function TripSummary({ trip, snapshot, settings, ask, change, onExtra, onReopen, onDone, reader, onMatch }: Props) {
  const insets = useSafeAreaInsets();
  const price = usePricing(ask, trip.shop, trip.lines, snapshot.matches, settings);
  useEffect(() => {
    const estimate = price(trip.lines);
    if (estimate) change((now) => setEstimate(now, trip.id, estimate, Date.now()));
    // The estimate is written once: writing it again changes nothing, and then nothing is drawn again.
  }, [price, trip, change]);

  const unpriced = trip.lines.filter((line) => line.price === null).length;
  const paid = trip.totalFrom === 'receipt';
  return (
    <ScrollView
      style={styles.screen} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 30 }]}
    >
      <View style={styles.head}>
        <View style={styles.badge}><Icon name="check" tint={color.card} size={30} /></View>
        <Txt accessibilityRole="header" style={styles.title}>הקנייה הסתיימה</Txt>
        <Txt style={styles.hint}>{`${trip.shop.name}, ${products(trip.lines.length)}`}</Txt>
        {trip.total !== null && <Txt style={styles.total}>{paid ? exact(trip.total) : `בערך ${exact(trip.total)}`}</Txt>}
        {trip.total !== null && !paid && unpriced > 0 && <Txt style={styles.hint}>{`לא כולל ${products(unpriced)} בלי מחיר`}</Txt>}
      </View>

      <View style={styles.part}>
        <Txt accessibilityRole="header" style={styles.partTitle}>הרגע האחרון</Txt>
        <LastMinute known={snapshot.items} onAdd={onExtra} />
        {trip.lines.filter(({ id, tickedAt }) => tickedAt > trip.finishedAt! && !isExtra(trip, id)).map(({ id, name, quantity }) => (
          <Txt key={id} style={styles.hint}>{`נוסף: ${name}${quantity === 1 ? '' : ` ×${quantity}`}`}</Txt>
        ))}
      </View>

      <Receipt
        trip={trip} reader={reader}
        onRead={(reading) => change((now) => applyReading(now, trip.id, reading, snapshot.matches, Date.now()))}
        onAnswer={(line, answer) => change((now) => answerGap(now, trip.id, line, answer, Date.now()))}
        onUpdate={(line) => {
          onMatch(line.name, {
            label: line.printed ?? line.name, anyBrand: false, byWeight: line.expected?.byWeight ?? false, barcodes: [line.code!], chainCodes: {},
          });
          change((now) => answerGap(now, trip.id, line, 'product', Date.now()));
        }}
      />

      <Paid key={trip.total} total={paid ? trip.total : null} onSave={(amount) => change((now) => setPaidTotal(now, trip.id, amount, Date.now()))} />

      <Button label="חזרה לרשימה" onPress={onDone} />
      {onReopen && <Button label="עוד לא סיימנו, להמשיך לקנות" tone="plain" onPress={onReopen} />}
    </ScrollView>
  );
}

/** The most a trip is taken to cost, in shekels. Above it, a digit was probably added. */
const MOST = 100_000;

function Paid({ total, onSave }: { total: number | null; onSave: (amount: number) => void }) {
  const [text, setText] = useState(total === null ? '' : (total / 100).toFixed(2));
  const amount = Number(text.replace(',', '.'));
  const usable = text.trim() !== '' && amount > 0 && amount <= MOST;
  const agorot = Math.round(amount * 100);
  return (
    <View style={styles.part}>
      <Txt accessibilityRole="header" style={styles.partTitle}>כמה שילמתם?</Txt>
      <View style={styles.row}>
        <Field
          value={text} onChangeText={setText} keyboardType="decimal-pad" inputMode="decimal" maxLength={9}
          placeholder="הסכום בקבלה" accessibilityLabel="הסכום ששולם, בשקלים" style={styles.field}
        />
        <Button label={agorot === total ? 'נשמר' : 'שמירה'} disabled={!usable || agorot === total} onPress={() => onSave(agorot)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 16, paddingHorizontal: 18 },
  head: { alignItems: 'center', gap: 4, paddingVertical: 12 },
  badge: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: color.leaf },
  title: { fontFamily: font.title, fontSize: 28, lineHeight: 38 },
  total: { fontFamily: font.title, fontSize: 32, lineHeight: 42, color: color.violet },
  hint: { fontSize: 16, lineHeight: 22, color: color.muted },
  part: { gap: 10, padding: 16, borderRadius: 18, backgroundColor: color.card },
  partTitle: { fontFamily: font.label, fontSize: 19, lineHeight: 26 },
  row: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, minWidth: 0 },
});
