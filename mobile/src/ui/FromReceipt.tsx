import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { readPaid } from '../budget/budget.ts';
import { itemText } from '../list/amounts.ts';
import type { Item } from '../list/list.ts';
import type { Purchase } from '../runout/suggest.ts';
import { exact, products, shopName } from '../shop/text.ts';
import { alreadyThere, bought, broughtHome, dayText, draftOf, knownNames, lacksLines, readDay } from '../trips/purchase.ts';
import type { DraftLine, Paid } from '../trips/purchase.ts';
import type { Reader } from '../trips/reader.ts';
import { addsUp } from '../trips/receipt.ts';
import type { Reading } from '../trips/receipt.ts';
import { recentShops } from '../trips/shopping.ts';
import type { Trip, TripShop } from '../trips/trips.ts';
import { findBranches } from '../trips/useBranches.ts';
import type { Branch } from '../trips/useBranches.ts';
import { Button, Chip, Field, Icon, Txt } from './basics.tsx';
import { weekday } from './paid.tsx';
import { Sheet } from './Past.tsx';
import { Capture, useReady } from './Receipt.tsx';
import { color, font } from './theme.ts';

const MOST_SHOPS = 6;

type Props = {
  trips: Trip[];
  branches: Branch[];
  items: Item[];
  purchases: Purchase[];
  reader: Reader;
  /** A purchase that was added with only an amount, and gets its products now. */
  into: Trip | null;
  /** `into`: the purchase these products belong to, when it is already there. */
  onSave: (paid: Paid, into: Trip | null) => void;
  onOpen: (id: string) => void;
  onBack: () => void;
};

/** A purchase made without the app: the receipt is photographed, what was read is checked, and only then it is saved. */
export function FromReceipt({ reader, items, purchases, onBack, ...rest }: Props) {
  const ready = useReady(reader);
  // The names as they were sent, because the answer counts them.
  const [known] = useState(() => knownNames(items, purchases));
  const [reading, setReading] = useState<Reading | null>(null);
  return (
    <Sheet title={rest.into ? 'המוצרים מהקבלה' : 'קנייה מקבלה'} onBack={onBack}>
      {reading
        ? <Check {...rest} items={items} reading={reading} lines={draftOf(reading, known)} />
        : ready === false
          ? <Txt style={styles.hint}>אי אפשר לקרוא קבלות כרגע. אפשר לנסות שוב מאוחר יותר, או להוסיף את הקנייה ביד במסך התקציב.</Txt>
          : ready && (
            <View style={styles.part}>
              <Capture
                reader={reader} lines={known.map((one) => ({ ...one, expected: null }))} otherwise="או להוסיף את הקנייה ביד במסך התקציב"
                hint="צלמו קבלה של קנייה שעשיתם, ונרשום אותה עם כל המוצרים. קבלה ארוכה אפשר לצלם בכמה תמונות, מלמעלה למטה."
                onRead={setReading}
              />
            </View>
          )}
    </Sheet>
  );
}

type CheckProps = Omit<Props, 'reader' | 'purchases' | 'onBack'> & { reading: Reading; lines: DraftLine[] };

function Check({ trips, branches, items, into, reading, lines: read, onSave, onOpen }: CheckProps) {
  const [lines, setLines] = useState(read);
  const [editing, setEditing] = useState<number | null>(null);
  const [shop, setShop] = useState<TripShop>(() => into?.shop ?? shopOf(reading.shop ?? '', branches));
  const [now] = useState(() => Date.now());
  const [day, setDay] = useState(() => {
    const at = reading.date ? readDay(reading.date, now) : null;
    // Without a date on the receipt it is not guessed: today is one tap away.
    return at === null ? '' : dayText(at);
  });
  const [amount, setAmount] = useState(reading.total !== null && reading.total > 0 ? reading.total.toFixed(2) : '');

  const at = into ? into.finishedAt : readDay(day, now);
  const total = readPaid(amount);
  const named = shop.name.trim() !== '';
  const paid = at !== null && total !== null && named && lines.length ? { shop, at, total, lines } : null;
  const there = into || !paid ? undefined : alreadyThere(trips, paid);
  const home = new Set(at === null ? [] : broughtHome(items, lines, at).map(({ id }) => id));
  const change = (key: number, next: Partial<DraftLine>) => setLines((all) => all.map((line) => (line.key === key ? { ...line, ...next } : line)));

  return (
    <>
      {!into && (
        <View style={styles.part}>
          <Txt style={styles.label}>איפה קניתם?</Txt>
          <Field
            value={shop.name} onChangeText={(name) => setShop({ id: null, chain: null, name })} maxLength={120}
            placeholder="שם החנות או הסניף" accessibilityLabel="שם החנות"
          />
          <Shops shop={shop} trips={trips} branches={branches} onChoose={setShop} />
          <Txt style={styles.label}>מתי?</Txt>
          <Field
            value={day} onChangeText={setDay} maxLength={10} keyboardType="numbers-and-punctuation" placeholder="למשל: 23.12"
            accessibilityLabel="תאריך הקנייה, יום וחודש"
          />
          {day.trim() === ''
            ? <View style={styles.chips}><Chip label="היום" onPress={() => setDay(dayText(now))} /></View>
            : <Txt accessibilityLiveRegion="polite" style={at === null ? styles.problem : styles.hint}>{at === null ? 'זה לא תאריך של קנייה מהשנה האחרונה.' : `${weekday(at)}, ${dayText(at)}`}</Txt>}
        </View>
      )}

      <View style={styles.part}>
        <Txt accessibilityRole="header" style={styles.title}>{products(lines.length)}</Txt>
        <Txt style={styles.hint}>לחיצה על מוצר מתקנת אותו.</Txt>
        {!addsUp(reading) && <Txt style={styles.problem}>השורות שקראנו לא מגיעות לסכום של הקבלה, אז אולי חסרה שורה או שמחיר נקרא לא נכון.</Txt>}
        {lines.map((line) => (editing === line.key
          ? (
            <Edit
              key={line.key} line={line} onSave={(next) => { change(line.key, next); setEditing(null); }}
              onRemove={() => { setLines((all) => all.filter(({ key }) => key !== line.key)); setEditing(null); }}
            />
          )
          : (
            <Pressable
              key={line.key} accessibilityRole="button" accessibilityHint="לתיקון" onPress={() => setEditing(line.key)}
              style={({ pressed }) => [styles.line, pressed && { opacity: 0.5 }]}
            >
              <View style={styles.grow}>
                <Txt>{itemText(bought(line))}</Txt>
                {line.printed !== line.name && <Txt style={styles.hint}>{line.printed}</Txt>}
              </View>
              <Txt style={styles.label}>{exact(line.price)}</Txt>
            </Pressable>
          )))}
        {home.size > 0 && (
          <View style={styles.home}>
            <Icon name="check" tint={color.leaf} size={20} />
            <Txt style={[styles.hint, styles.grow]}>
              {`יירדו מהרשימה, כי נקנו: ${items.filter(({ id }) => home.has(id)).map((item) => itemText(item)).join(', ')}.`}
            </Txt>
          </View>
        )}
      </View>

      <View style={styles.part}>
        <Txt style={styles.label}>כמה שילמתם בסך הכול?</Txt>
        <Field
          value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={10} placeholder="סכום בשקלים"
          accessibilityLabel="הסכום ששולם, בשקלים"
        />
      </View>

      {there && (
        <View style={styles.part}>
          <Txt style={styles.problem}>{`כבר רשומה קנייה באותו יום: ${there.shop.name}${there.total === null ? '' : `, ${exact(there.total)}`}.`}</Txt>
          <View style={styles.chips}>
            {lacksLines(there) && paid && <Chip label="להוסיף לה את המוצרים" onPress={() => onSave(paid, there)} />}
            <Chip label="לפתוח אותה" onPress={() => onOpen(there.id)} />
          </View>
        </View>
      )}
      <Button label={there ? 'לשמור כקנייה נוספת' : 'שמירת הקנייה'} disabled={!paid || editing !== null} onPress={() => paid && onSave(paid, into)} />
      {!paid && <Txt style={styles.hint}>{`כדי לשמור חסר: ${missing(named, at !== null, total !== null, lines.length > 0)}.`}</Txt>}
    </>
  );
}

const missing = (shop: boolean, day: boolean, total: boolean, lines: boolean) =>
  [shop ? '' : 'החנות', day ? '' : 'התאריך', total ? '' : 'הסכום', lines ? '' : 'מוצר אחד לפחות'].filter(Boolean).join(', ');

const toShop = (branch: Branch): TripShop => ({ id: branch.id, chain: branch.chain, name: shopName(branch) });

/** A branch only when the receipt names exactly it. A wrong one would teach wrong prices. */
function shopOf(printed: string, branches: Branch[]): TripShop {
  const name = printed.trim().replace(/\s+/g, ' ').slice(0, 120);
  const branch = branches.find((one) => shopName(one) === name);
  return branch ? toShop(branch) : { id: null, chain: null, name };
}

/** The shops of the last trips, or the branches that fit what is written. */
function Shops({ shop, trips, branches, onChoose }: { shop: TripShop; trips: Trip[]; branches: Branch[]; onChoose: (shop: TripShop) => void }) {
  if (shop.id !== null) return null;
  const text = shop.name.trim();
  const recent = recentShops(trips, 50).filter(({ name }) => name !== text && text.split(/\s+/).every((word) => name.includes(word)));
  const names = new Set(recent.map(({ name }) => name));
  const found = text ? findBranches(branches, text).map(toShop).filter(({ name }) => !names.has(name)) : [];
  const shown = [...recent, ...found].slice(0, MOST_SHOPS);
  return shown.length > 0 && (
    <View style={styles.chips}>
      {shown.map((one) => <Chip key={one.id ?? one.name} label={one.name} onPress={() => onChoose(one)} />)}
    </View>
  );
}

function Edit({ line, onSave, onRemove }: { line: DraftLine; onSave: (next: Partial<DraftLine>) => void; onRemove: () => void }) {
  const [name, setName] = useState(line.name);
  const [text, setText] = useState((line.price / 100).toFixed(2));
  const price = text === (line.price / 100).toFixed(2) ? line.price : readPaid(text);
  const usable = name.trim() !== '' && price !== null;
  const save = () => { if (usable) onSave({ name: name.trim().replace(/\s+/g, ' '), price }); };
  return (
    <View style={styles.edit}>
      <Field value={name} onChangeText={setName} maxLength={200} accessibilityLabel="שם המוצר" />
      <Field value={text} onChangeText={setText} onSubmitEditing={save} keyboardType="decimal-pad" maxLength={10} accessibilityLabel="מה ששולם על המוצר, בשקלים" />
      <View style={styles.chips}>
        <Button label="אישור" disabled={!usable} onPress={save} />
        <Button label="הסרה" tone="plain" textStyle={{ color: color.danger }} onPress={onRemove} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  part: { gap: 10, padding: 16, borderRadius: 18, backgroundColor: color.card },
  title: { fontFamily: font.label, fontSize: 19, lineHeight: 26 },
  label: { fontFamily: font.label },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  problem: { fontSize: 15, lineHeight: 21, color: color.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  grow: { flex: 1, minWidth: 0 },
  home: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 10, borderTopWidth: 1.5, borderColor: color.line },
  edit: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: color.violetPale },
});
