import { inUnit } from '@prismart/match';
import type { Amount } from '@prismart/match';
import { StyleSheet, View } from 'react-native';
import { steps, unitName, valueText } from '../list/amounts.ts';
import { Chip, Stepper } from './basics.tsx';

type Props = { amount: Amount; onChange: (next: Pick<Amount, 'unit' | 'value'>) => void };

/** How many or how much, and in which unit when there is a choice of two. */
export function AmountPicker({ amount, onChange }: Props) {
  const { unit, value, units } = amount;
  const { less, more } = steps(amount);
  return (
    <View style={styles.all}>
      {units.length > 1 && units.map((one) => (
        <Chip
          key={one} label={unitName[one]} accessibilityLabel={`לפי ${unitName[one]}`} selected={one === unit}
          onPress={() => { if (one !== unit) onChange(inUnit(amount, one)); }}
        />
      ))}
      <Stepper
        text={unit === 'count' ? `${value}` : valueText(amount)}
        onLess={less === null ? null : () => onChange({ unit, value: less })}
        onMore={more === null ? null : () => onChange({ unit, value: more })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
