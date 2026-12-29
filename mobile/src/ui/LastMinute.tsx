import { Pressable, StyleSheet, View } from 'react-native';
import { written } from '../list/amounts.ts';
import { guessCategory } from '../list/categories.ts';
import type { Item } from '../list/list.ts';
import { splitItems } from '../list/quantity.ts';
import { Field, Icon } from './basics.tsx';
import { color } from './theme.ts';

/** What is written is held outside, so that it is not lost when the trip ends while someone writes. */
export type Draft = { text: string; onText: (text: string) => void };
type Props = Draft & { known: Item[]; onAdd: (item: Pick<Item, 'name' | 'quantity' | 'category'>) => void };

/** For what was taken without being on the list. It goes in as already bought. */
export function LastMinute({ known, text, onText, onAdd }: Props) {
  const add = () => {
    for (const part of splitItems(text)) {
      const { name, quantity } = written(part);
      if (name.trim()) onAdd({ name: name.trim(), quantity, category: guessCategory(name, known) });
    }
    onText('');
  };
  return (
    <View style={styles.row}>
      <Field
        value={text} onChangeText={onText} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done" maxLength={200}
        placeholder="לקחתם עוד משהו?" accessibilityLabel="מוצר של הרגע האחרון" style={styles.field}
      />
      <Pressable
        accessibilityRole="button" accessibilityLabel="הוספה למה שנקנה" onPress={add} disabled={!text.trim()}
        style={({ pressed }) => [styles.add, (pressed || !text.trim()) && { opacity: 0.45 }]}
      >
        <Icon name="plus" tint={color.card} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  field: { flex: 1, minWidth: 0 },
  add: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: color.violet },
});
