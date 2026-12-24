import { Pressable, StyleSheet, View } from 'react-native';
import { Txt } from './basics.tsx';
import { color } from './theme.ts';

type Props<T> = { label: string; options: { value: T; label: string }[]; value: T | null; onChoose: (value: T) => void };

/** One of a few. */
export function Choices<T extends string | number>({ label, options, value, onChoose }: Props<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value} accessibilityRole="radio" aria-checked={chosen} onPress={() => onChoose(option.value)}
            style={({ pressed }) => [styles.choice, chosen && styles.chosen, pressed && { opacity: 0.6 }]}
          >
            <Txt style={[styles.text, chosen && { color: color.card }]}>{option.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    minHeight: 44, minWidth: 44, borderRadius: 22, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.card,
    paddingHorizontal: 13, alignItems: 'center', justifyContent: 'center',
  },
  chosen: { backgroundColor: color.violet, borderColor: color.violet },
  text: { fontSize: 15, lineHeight: 20 },
});
