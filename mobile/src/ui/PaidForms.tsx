import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { addMonths, monthOf, moveDay, readPaid } from '../budget/budget.ts';
import { addPaidTrip, deleteTrip, setPaidTotal } from '../trips/trips.ts';
import type { Trip } from '../trips/trips.ts';
import type { TripsStore } from '../trips/useTrips.ts';
import { Button, Chip, Field, Icon, Txt } from './basics.tsx';
import { color, font } from './theme.ts';

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const KNOWN = 4;

type AddProps = {
  trips: Trip[];
  /** The month on the screen, which the purchase probably belongs to. */
  month: string;
  change: TripsStore['change'];
  onAdded: (at: number) => void;
};

/** A purchase that never was a list, such as cash at the market. */
export function AddPaid(props: AddProps) {
  const [open, setOpen] = useState(false);
  // A form of its own each time, so that "today" is the day it was opened.
  return open ? <AddForm {...props} onClose={() => setOpen(false)} /> : <Button label="הוספת קנייה ביד" tone="pale" onPress={() => setOpen(true)} />;
}

function AddForm({ trips, month, change, onAdded, onClose }: AddProps & { onClose: () => void }) {
  const [shop, setShop] = useState('');
  const [text, setText] = useState('');
  const [now] = useState(() => Date.now());
  const [at, setAt] = useState(() => (monthOf(now) === month ? now : moveDay(Date.parse(`${addMonths(month, 1)}-01T12:00`), -1, now)));
  const amount = readPaid(text);
  const known = [...new Set(trips.map((trip) => trip.shop.name))].slice(0, KNOWN);
  const usable = shop.trim() !== '' && amount !== null;
  const save = () => {
    if (!usable) return;
    change((state) => addPaidTrip(state, Crypto.randomUUID(), { id: null, chain: null, name: shop }, at, amount, Date.now()));
    onClose();
    onAdded(at);
  };
  return (
    <View style={styles.form}>
      <Txt style={styles.label}>איפה קניתם?</Txt>
      <Field value={shop} onChangeText={setShop} maxLength={120} placeholder="למשל: השוק" accessibilityLabel="שם החנות" />
      {known.length > 0 && (
        <View style={styles.chips}>
          {known.map((name) => <Chip key={name} label={name} selected={name === shop} onPress={() => setShop(name)} />)}
        </View>
      )}
      <Txt style={styles.label}>כמה שילמתם?</Txt>
      <Amount text={text} onChange={setText} onDone={save} />
      <Txt style={styles.label}>מתי?</Txt>
      <View style={styles.day}>
        <Step label="יום קודם" name="back" onPress={() => setAt(moveDay(at, -1, now))} />
        <Txt accessibilityLiveRegion="polite">{dayText(at, now)}</Txt>
        <Step label="יום אחרי" name="forward" disabled={at === now} onPress={() => setAt(moveDay(at, 1, now))} />
      </View>
      <View style={styles.buttons}>
        <Button label="הוספה" disabled={!usable} onPress={save} />
        <Button label="ביטול" tone="plain" onPress={onClose} />
      </View>
    </View>
  );
}

function dayText(at: number, now: number): string {
  const date = new Date(at);
  const day = `${date.getDate()}.${date.getMonth() + 1}`;
  if (at === now) return `היום, ${day}`;
  return `יום ${DAYS[date.getDay()]}, ${day}`.replace('יום שבת', 'שבת');
}

/** Corrects what a trip cost, or removes one that never was. */
export function FixTrip({ trip: { id, total, totalFrom }, change }: { trip: Trip; change: TripsStore['change'] }) {
  const [open, setOpen] = useState<'amount' | 'delete' | null>(null);
  const [text, setText] = useState(total !== null && totalFrom === 'receipt' ? (total / 100).toFixed(2) : '');
  const amount = readPaid(text);
  const save = () => {
    if (amount !== null) change((state) => setPaidTotal(state, id, amount, Date.now()));
    setOpen(null);
  };
  if (open === 'amount') {
    return (
      <View style={styles.form}>
        <Txt style={styles.label}>כמה שילמתם?</Txt>
        <Amount text={text} onChange={setText} onDone={save} />
        <View style={styles.buttons}>
          <Button label="שמירה" disabled={amount === null} onPress={save} />
          <Button label="ביטול" tone="plain" onPress={() => setOpen(null)} />
        </View>
      </View>
    );
  }
  if (open === 'delete') {
    return (
      <View style={styles.form}>
        <Txt style={styles.label}>למחוק את הקנייה? היא תימחק לכל מי שברשימה, ואי אפשר לשחזר אותה.</Txt>
        <View style={styles.buttons}>
          <Button label="מחיקה" tone="pale" textStyle={{ color: color.danger }} onPress={() => change((state) => deleteTrip(state, id, Date.now()))} />
          <Button label="להשאיר" tone="plain" onPress={() => setOpen(null)} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.buttons}>
      <Button label={totalFrom === 'receipt' ? 'תיקון הסכום' : 'כמה שילמתם?'} tone="plain" style={styles.link} onPress={() => setOpen('amount')} />
      <Button label="מחיקה" tone="plain" style={styles.link} textStyle={{ color: color.danger }} accessibilityLabel="מחיקת הקנייה" onPress={() => setOpen('delete')} />
    </View>
  );
}

function Amount({ text, onChange, onDone }: { text: string; onChange: (text: string) => void; onDone: () => void }) {
  return (
    <Field
      value={text} onChangeText={onChange} onSubmitEditing={onDone} keyboardType="decimal-pad" returnKeyType="done" maxLength={10}
      placeholder="סכום בשקלים" accessibilityLabel="הסכום ששולם, בשקלים"
    />
  );
}

function Step({ label, name, disabled = false, onPress }: { label: string; name: 'back' | 'forward'; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.step, (disabled || pressed) && { opacity: 0.3 }]}
    >
      <Icon name={name} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10, paddingTop: 4 },
  label: { fontFamily: font.label },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, backgroundColor: color.violetPale },
  step: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  link: { paddingHorizontal: 0, marginEnd: 14 },
});
