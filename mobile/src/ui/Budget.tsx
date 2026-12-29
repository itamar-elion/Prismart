import { amountOf as readAmount } from '@prismart/match';
import { useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addMonths, byCategory, daysIn, month, monthOf, readBudget, sameTimeBefore, trend, usualByCategory, usualTotal } from '../budget/budget.ts';
import type { Month } from '../budget/budget.ts';
import { advice } from '../budget/save.ts';
import { useCheaperShop } from '../budget/useCheaperShop.ts';
import { itemText, weightText } from '../list/amounts.ts';
import { category } from '../list/categories.ts';
import { choose, settingsOf } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { about, exact, products } from '../shop/text.ts';
import type { Ask } from '../shop/useAnswer.ts';
import type { From, Trip, TripLine } from '../trips/trips.ts';
import type { TripsStore } from '../trips/useTrips.ts';
import { Button, Field, Icon, Txt } from './basics.tsx';
import { AddPaid, FixTrip } from './PaidForms.tsx';
import { MonthBars } from './MonthBars.tsx';
import { color, ESTIMATE, font } from './theme.ts';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const monthName = (key: string) => MONTHS[Number(key.slice(5)) - 1]!;
const FEW_CATEGORIES = 5;

type Props = {
  trips: Trip[];
  settings: SettingsStore;
  /** null: no prices to compare with. */
  ask: Ask | null;
  /** Changes the trips. null until they are open. */
  change: TripsStore['change'] | null;
};

export function BudgetScreen({ trips, settings, ask, change }: Props) {
  const own = settingsOf(useSyncExternalStore(settings.subscribe, settings.get, settings.get).state);
  const insets = useSafeAreaInsets();
  const now = Date.now();
  const current = monthOf(now);
  /** null: the current month, also after midnight of its last day. */
  const [chosen, setChosen] = useState<string | null>(null);
  const key = chosen ?? current;
  const { shop, failed } = useCheaperShop(ask, trips, own, now);

  const shown = month(trips, key);
  const first = trips.reduce((least, { finishedAt }) => (monthOf(finishedAt) < least ? monthOf(finishedAt) : least), current);
  const show = (next: string) => setChosen(next === current ? null : next);
  const setBudget = (budget: number) => settings.change((before) => choose(before, 'budget', budget, Date.now()));
  const months = trend(trips, current);
  const suggestions = key === current ? advice(trips, now, shop) : [];

  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'ios'} style={styles.screen}>
      <ScrollView
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40 }]}
      >
        <Txt accessibilityRole="header" style={styles.title}>תקציב</Txt>

        <View style={styles.main}>
          <View style={styles.months}>
            <Arrow label="החודש הקודם" name="back" disabled={key <= first} onPress={() => show(addMonths(key, -1))} />
            <Txt accessibilityLiveRegion="polite" style={styles.month}>{`${monthName(key)} ${key.slice(0, 4)}`}</Txt>
            <Arrow label="החודש הבא" name="forward" disabled={key >= current} onPress={() => show(addMonths(key, 1))} />
          </View>
          <Spent month={shown} budget={own.budget} daysLeft={key === current ? daysIn(key) - new Date(now).getDate() : null} />
          {key === current && <Compared spent={shown.total} before={sameTimeBefore(trips, now)} name={monthName(addMonths(key, -1))} />}
          <BudgetForm key={own.budget} budget={own.budget} usual={usualTotal(trips, current)} onSet={setBudget} />
        </View>

        {trips.length === 0 && (
          <Txt style={styles.hint}>
            כאן יופיעו הקניות שלכם, לאן הולך הכסף ואיפה אפשר לחסוך. זה מתחיל אחרי הקנייה הראשונה שתסיימו באפליקציה, או כשתוסיפו כאן קנייה ביד.
          </Txt>
        )}

        {suggestions.length > 0 && (
          <Group title="איפה אפשר לחסוך">
            {suggestions.map(({ key: id, title, text, saving, from }) => (
              <View key={id} style={styles.advice}>
                <Txt style={styles.label}>{title}</Txt>
                {saving && <Txt style={styles.saving}>{saving}</Txt>}
                <Txt style={styles.hint}>{text}</Txt>
                <Source from={from} />
              </View>
            ))}
          </Group>
        )}
        {key === current && failed && (
          <Txt style={styles.hint}>לא הצלחנו לבדוק את המחירים של היום, ולכן אין כרגע השוואה לחנויות אחרות.</Txt>
        )}

        {months.length > 1 && (
          <Group title="מגמה">
            <MonthBars
              months={months.map((one) => ({ ...one, name: monthName(one.key) }))} chosen={key} budget={own.budget * 100} onChoose={show}
            />
          </Group>
        )}

        {byCategory(shown).some((part) => part.category !== null) && (
          <Group title="לאן הלך הכסף">
            <Categories key={key} month={shown} usual={key === current ? new Map() : usualByCategory(trips, key)} />
          </Group>
        )}

        {(trips.length > 0 || change) && (
          <Group title="הקניות">
            {trips.length > 0 && shown.trips.length === 0 && <Txt style={styles.hint}>{`אין קניות ב${monthName(key)}.`}</Txt>}
            {shown.trips.map((trip) => <TripRow key={trip.id} trip={trip} change={change} />)}
            {change && <AddPaid key={key} trips={trips} month={key} change={change} onAdded={(at) => show(monthOf(at))} />}
          </Group>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Arrow({ label, name, disabled, onPress }: { label: string; name: 'back' | 'forward'; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.arrow, (disabled || pressed) && { opacity: 0.3 }]}
    >
      <Icon name={name} />
    </Pressable>
  );
}

/** Totals with an estimate in them are "about", because agorot would only pretend to be exact. */
const amountOf = ({ total, estimate }: Pick<Month, 'total' | 'estimate'>) => (estimate > 0 ? `בערך ${about(total)}` : about(total));

function Spent({ month: shown, budget, daysLeft }: { month: Month; budget: number; daysLeft: number | null }) {
  const { total, receipt, estimate, unpricedItems, unpricedTrips } = shown;
  const left = budget * 100 - total;
  const around = estimate > 0 ? 'בערך ' : '';
  const share = (part: number) => `${(100 * part) / Math.max(budget * 100, total, 1)}%` as const;
  const missing = [
    unpricedTrips ? (unpricedTrips === 1 ? 'קנייה אחת בלי מחיר' : `${unpricedTrips} קניות בלי מחיר`) : '',
    unpricedItems ? `${products(unpricedItems)} בלי מחיר` : '',
  ].filter(Boolean).join(' ו־');
  return (
    <>
      <Txt style={styles.total}>{amountOf(shown)}</Txt>
      {budget > 0 && (
        <>
          <View style={styles.meter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {receipt > 0 && <View style={{ width: share(receipt), backgroundColor: left < 0 ? color.danger : color.violet }} />}
            {estimate > 0 && <View style={{ width: share(estimate), backgroundColor: left < 0 ? OVER_ESTIMATE : ESTIMATE }} />}
          </View>
          <Txt style={[styles.label, left < 0 && { color: color.danger }]}>
            {left < 0 ? `חריגה של ${around}${about(-left)} מתקציב של ${about(budget * 100)}` : `נשארו ${around}${about(left)} מתוך ${about(budget * 100)}${days(daysLeft)}`}
          </Txt>
        </>
      )}
      {total > 0 && (
        <Txt style={styles.hint}>
          {!estimate ? 'הכול לפי מה ששולם.' : !receipt ? 'הכול בהערכה, בלי קבלות.' : `${about(receipt)} ששולמו, ועוד ${about(estimate)} בהערכה.`}
        </Txt>
      )}
      {missing !== '' && <Txt style={styles.warning}>{`לא כולל ${missing}, ולכן הסכום האמיתי גבוה יותר.`}</Txt>}
    </>
  );
}
const OVER_ESTIMATE = '#E39A8D';

function days(left: number | null): string {
  if (left === null) return '';
  return left === 0 ? ', והיום היום האחרון בחודש' : left === 1 ? ', ליום אחד' : left === 2 ? ', ליומיים' : `, ל־${left} ימים`;
}

function Compared({ spent, before, name }: { spent: number; before: number | null; name: string }) {
  if (before === null) return null;
  const more = spent - before;
  // A few shekels either way are the same month.
  const text = Math.abs(more) < Math.max(2000, before / 20) ? `בערך כמו ב${name} עד אותו יום`
    : `${about(Math.abs(more))} ${more > 0 ? 'יותר' : 'פחות'} מאשר ב${name} עד אותו יום`;
  return <Txt style={styles.hint}>{text}</Txt>;
}

function BudgetForm({ budget, usual, onSet }: { budget: number; usual: number | null; onSet: (budget: number) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(budget ? String(budget) : '');
  const amount = readBudget(text);
  // Rounded up, so that an ordinary month fits in it.
  const suggested = usual === null ? null : Math.ceil(usual / 10_000) * 100;
  const save = () => {
    if (amount === null) return;
    onSet(amount);
    setOpen(false);
  };
  if (!open) {
    return budget
      ? <Button label="שינוי התקציב" tone="plain" style={styles.link} onPress={() => setOpen(true)} />
      : <Button label="קביעת תקציב חודשי" onPress={() => setOpen(true)} />;
  }
  return (
    <View style={styles.form}>
      <Txt style={styles.label}>כמה תרצו להוציא על קניות בחודש, בשקלים?</Txt>
      <Field
        autoFocus value={text} onChangeText={setText} onSubmitEditing={save} keyboardType="number-pad" returnKeyType="done"
        maxLength={7} accessibilityLabel="תקציב חודשי בשקלים" placeholder={suggested ? String(suggested) : ''}
      />
      {suggested !== null && (
        <Button
          label={`לקבוע ${about(suggested * 100)}, כמו חודש רגיל`} tone="pale"
          onPress={() => onSet(suggested)}
        />
      )}
      <View style={styles.buttons}>
        <Button label="שמירה" disabled={amount === null} onPress={save} />
        <Button label="ביטול" tone="plain" onPress={() => { setText(budget ? String(budget) : ''); setOpen(false); }} />
        {budget > 0 && <Button label="בלי תקציב" tone="plain" textStyle={{ color: color.danger }} onPress={() => onSet(0)} />}
      </View>
    </View>
  );
}

function Categories({ month: shown, usual }: { month: Month; usual: Map<string, number> }) {
  const [all, setAll] = useState(false);
  const parts = byCategory(shown);
  const most = Math.max(...parts.map(({ amount }) => amount));
  return (
    <>
      {parts.slice(0, all ? undefined : FEW_CATEGORIES).map(({ category: name, amount }) => {
        const before = name === null ? undefined : usual.get(name);
        const change = before && Math.abs(amount - before) >= Math.max(2000, before / 5) ? amount - before : 0;
        return (
          <View key={name ?? ''} style={styles.part}>
            <View style={styles.row}>
              <Txt style={styles.grow}>{name === null ? 'בלי פירוט' : category(name).name}</Txt>
              <Txt style={styles.label}>{about(amount)}</Txt>
            </View>
            <View style={[styles.bar, { width: `${(100 * amount) / most}%` }, name === null && { backgroundColor: color.muted }]} />
            {change !== 0 && <Txt style={styles.hint}>{`${about(Math.abs(change))} ${change > 0 ? 'יותר' : 'פחות'} מבחודש רגיל`}</Txt>}
          </View>
        );
      })}
      {parts.length > FEW_CATEGORIES && (
        <Button label={all ? 'להציג פחות' : `עוד ${parts.length - FEW_CATEGORIES} קטגוריות`} tone="plain" style={styles.link} onPress={() => setAll(!all)} />
      )}
      {shown.estimate > 0 && <Txt style={styles.hint}>כולל מחירים משוערים, של מה שנקנה בלי קבלה.</Txt>}
    </>
  );
}

function Source({ from }: { from: From }) {
  return (
    <View style={styles.source}>
      <View style={[styles.dot, { backgroundColor: from === 'receipt' ? color.violet : ESTIMATE }]} />
      <Txt style={styles.small}>{from === 'receipt' ? 'שולם' : 'הערכה'}</Txt>
    </View>
  );
}

const priceText = (price: number | null, from: From) =>
  (price === null ? 'בלי מחיר' : from === 'receipt' ? exact(price) : `בערך ${about(price)}`);

/** What a receipt weighed is said by its weight, and the rest as it stood on the list. */
function lineText(line: TripLine): string {
  const { expected, priceFrom } = line;
  return priceFrom === 'receipt' && expected?.byWeight ? `${readAmount(line, { byWeight: true }).title}, ${weightText(expected.amount)}` : itemText(line);
}

function TripRow({ trip, change }: { trip: Trip; change: Props['change'] }) {
  const { finishedAt, shop, total, totalFrom, lines } = trip;
  const [open, setOpen] = useState(false);
  const date = new Date(finishedAt);
  return (
    <View>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={styles.trip}>
        <View style={styles.grow}>
          <Txt style={styles.label}>{shop.name}</Txt>
          <Txt style={styles.hint}>{`${date.getDate()}.${date.getMonth() + 1}${lines.length ? `, ${products(lines.length)}` : ''}`}</Txt>
        </View>
        <View style={styles.end}>
          <Txt style={styles.label}>{priceText(total, totalFrom)}</Txt>
          {total !== null && <Source from={totalFrom} />}
        </View>
        <Icon name={open ? 'up' : 'down'} tint={color.muted} size={18} />
      </Pressable>
      {open && (
        <View style={styles.lines}>
          {lines.length === 0 && <Txt style={styles.hint}>אין פירוט של מוצרים.</Txt>}
          {lines.map((line) => (
            <View key={line.id} style={styles.row}>
              <Txt style={[styles.grow, styles.line]}>{lineText(line)}</Txt>
              <Txt style={[styles.line, line.priceFrom === 'estimate' && { color: color.muted }]}>{priceText(line.price, line.priceFrom)}</Txt>
            </View>
          ))}
          {change && <FixTrip key={total} trip={trip} change={change} />}
        </View>
      )}
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Txt accessibilityRole="header" style={styles.groupTitle}>{title}</Txt>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 18, paddingHorizontal: 18 },
  title: { fontFamily: font.title, fontSize: 30, lineHeight: 40, minHeight: 48 },
  main: { gap: 8, padding: 18, borderRadius: 22, backgroundColor: color.violetPale },
  months: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -10, marginTop: -8 },
  month: { fontFamily: font.label, fontSize: 18 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  total: { fontFamily: font.title, fontSize: 38, lineHeight: 48, color: color.violet },
  meter: { flexDirection: 'row', gap: 2, height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: color.card },
  warning: { fontSize: 15, lineHeight: 21, color: color.danger },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  small: { fontSize: 13, lineHeight: 18, color: color.muted },
  label: { fontFamily: font.label },
  link: { alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 44 },
  form: { gap: 10, paddingTop: 6 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  group: { gap: 8 },
  groupTitle: { fontFamily: font.title, fontSize: 21, lineHeight: 28 },
  card: { gap: 14, padding: 16, borderRadius: 18, backgroundColor: color.card },
  advice: { gap: 2 },
  saving: { fontFamily: font.label, color: '#2F7A40' },
  source: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  part: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  bar: { height: 8, borderStartEndRadius: 4, borderEndEndRadius: 4, backgroundColor: color.violet },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  end: { alignItems: 'flex-end' },
  lines: { gap: 4, paddingTop: 10 },
  line: { fontSize: 15, lineHeight: 21 },
});
