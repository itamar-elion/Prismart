import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import type { Month } from '../budget/budget.ts';
import { about } from '../shop/text.ts';
import { Txt } from './basics.tsx';
import { color, ESTIMATE, font } from './theme.ts';

const HEIGHT = 140;
/** Above the tallest column, for its amount. */
const CAP = 22;

type Props = {
  months: (Month & { name: string })[];
  /** The month on the screen. A touch on a column shows another. */
  chosen: string;
  /** In agorot. 0: none. */
  budget: number;
  onChoose: (key: string) => void;
};

/** A column for each month, the oldest at the start: what receipts say below, and what is only an estimate on top of it. */
export function MonthBars({ months, chosen, budget, onChoose }: Props) {
  const most = Math.max(budget, ...months.map(({ total }) => total), 1);
  const height = (amount: number) => (HEIGHT * amount) / most;
  const estimates = months.some(({ estimate }) => estimate > 0);
  return (
    <View style={styles.chart}>
      <View>
        <View style={styles.columns}>
          {months.map(({ key, name, total, receipt, estimate }) => (
            <Pressable
              key={key} accessibilityRole="button" aria-selected={key === chosen} onPress={() => onChoose(key)}
              accessibilityLabel={`${name}: ${about(total)}${estimate ? `, מתוכם ${about(estimate)} בהערכה` : ''}`}
              style={({ pressed }) => [styles.column, pressed && { opacity: 0.6 }]}
            >
              {estimate > 0 && <View style={[styles.bar, styles.top, { height: height(estimate), backgroundColor: ESTIMATE }]} />}
              {receipt > 0 && (
                <View style={[styles.bar, estimate > 0 ? styles.under : styles.top, { height: height(receipt), backgroundColor: color.violet }]} />
              )}
            </Pressable>
          ))}
        </View>
        {budget > 0 && (
          <View pointerEvents="none" style={[styles.budget, { bottom: height(budget) - 1 }]}>
            <Svg width="100%" height={2}>
              <Line x1="0" y1="1" x2="100%" y2="1" stroke={color.muted} strokeWidth={1.5} strokeDasharray="6 4" />
            </Svg>
          </View>
        )}
        {/* Over the line of the budget, which would otherwise run through the numbers. */}
        <View pointerEvents="none" style={styles.amounts} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {months.map(({ key, total }) => (
            <View key={key} style={[styles.place, { paddingBottom: height(total) + 2 }]}>
              <Txt numberOfLines={1} style={styles.amount}>{Math.round(total / 100).toLocaleString('en-US')}</Txt>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.names}>
        {months.map(({ key, name }) => (
          <Txt key={key} numberOfLines={1} style={[styles.name, key === chosen && styles.chosen]}>{name}</Txt>
        ))}
      </View>
      <View style={styles.legend}>
        <Key tint={color.violet} label="שולם, לפי קבלה או סכום שהקלדתם" />
        {estimates && <Key tint={ESTIMATE} label="הערכה" />}
        {budget > 0 && (
          <View style={styles.key}>
            <Svg width={18} height={2}><Line x1="0" y1="1" x2="18" y2="1" stroke={color.muted} strokeWidth={1.5} strokeDasharray="6 4" /></Svg>
            <Txt style={styles.legendText}>{`התקציב היום, ${about(budget)}`}</Txt>
          </View>
        )}
      </View>
    </View>
  );
}

function Key({ tint, label }: { tint: string; label: string }) {
  return (
    <View style={styles.key}>
      <View style={[styles.swatch, { backgroundColor: tint }]} />
      <Txt style={styles.legendText}>{label}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { gap: 6 },
  columns: { flexDirection: 'row', height: HEIGHT + CAP, borderBottomWidth: 1, borderBottomColor: color.line },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: 24 },
  top: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  under: { borderTopWidth: 2, borderTopColor: color.card },
  amounts: { position: 'absolute', start: 0, end: 0, top: 0, bottom: 0, flexDirection: 'row' },
  place: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  amount: { fontSize: 13, lineHeight: 18, paddingHorizontal: 3, textAlign: 'center', backgroundColor: color.card },
  budget: { position: 'absolute', start: 0, end: 0 },
  names: { flexDirection: 'row' },
  name: { flex: 1, fontSize: 12, lineHeight: 18, textAlign: 'center', color: color.muted },
  chosen: { color: color.ink, fontFamily: font.label },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, paddingTop: 4 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { fontSize: 13, lineHeight: 18, color: color.muted },
});
