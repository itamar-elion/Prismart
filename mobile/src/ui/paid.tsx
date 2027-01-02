// How a purchase that ended is told, in the budget and among the past purchases.
import { amountOf } from '@prismart/match';
import { StyleSheet, View } from 'react-native';
import { itemText, weightText } from '../list/amounts.ts';
import { about, exact } from '../shop/text.ts';
import type { From, TripLine } from '../trips/trips.ts';
import { Txt } from './basics.tsx';
import { color, ESTIMATE } from './theme.ts';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
/** Of 'YYYY-MM'. */
export const monthName = (key: string) => MONTHS[Number(key.slice(5)) - 1]!;

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
/** "יום שני", "שבת". */
export const weekday = (at: number) => `יום ${DAYS[new Date(at).getDay()]}`.replace('יום שבת', 'שבת');

export const priceText = (price: number | null, from: From) =>
  (price === null ? 'בלי מחיר' : from === 'receipt' ? exact(price) : `בערך ${about(price)}`);

/** What a receipt weighed is said by its weight, and the rest as it stood on the list. */
export function lineText(line: TripLine): string {
  const { expected, priceFrom } = line;
  return priceFrom === 'receipt' && expected?.byWeight ? `${amountOf(line, { byWeight: true }).title}, ${weightText(expected.amount)}` : itemText(line);
}

export function Source({ from }: { from: From }) {
  return (
    <View style={styles.source}>
      <View style={[styles.dot, { backgroundColor: from === 'receipt' ? color.violet : ESTIMATE }]} />
      <Txt style={styles.small}>{from === 'receipt' ? 'שולם' : 'הערכה'}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  source: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  small: { fontSize: 13, lineHeight: 18, color: color.muted },
});
