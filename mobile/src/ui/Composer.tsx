import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CATEGORIES, category, guessCategory } from '../list/categories.ts';
import type { Item } from '../list/list.ts';
import { Chip, Field, Icon, Stepper } from './basics.tsx';
import { color } from './theme.ts';

type Props = { known: Item[]; onAdd: (item: Pick<Item, 'name' | 'quantity' | 'category'>) => void };

export function Composer({ known, onAdd }: Props) {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [chosen, setChosen] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const typing = name.trim() !== '';
  const key = chosen ?? guessCategory(name, known);

  function add() {
    if (!typing) return;
    onAdd({ name, quantity, category: key });
    setName('');
    setQuantity(1);
    setChosen(null);
    setChoosing(false);
  }

  return (
    <View style={styles.composer}>
      <View style={styles.row}>
        <Field
          value={name} onChangeText={setName} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done"
          placeholder="מה חסר?" accessibilityLabel="שם המוצר" maxLength={200} style={styles.input}
        />
        <Pressable
          accessibilityRole="button" accessibilityLabel="הוספה לרשימה" disabled={!typing} onPress={add}
          style={({ pressed }) => [styles.add, pressed && { opacity: 0.6 }]}
        >
          <Icon name="plus" tint={color.card} size={26} />
        </Pressable>
      </View>
      {typing && (
        <View style={styles.details}>
          <Chip label={category(key).name} selected={choosing} onPress={() => setChoosing(!choosing)} />
          <Stepper value={quantity} onChange={setQuantity} />
        </View>
      )}
      {typing && choosing && (
        <CategoryChips selected={key} onSelect={(next) => { setChosen(next); setChoosing(false); }} />
      )}
    </View>
  );
}

export function CategoryChips({ selected, onSelect }: { selected: string; onSelect: (key: string) => void }) {
  return (
    <ScrollView
      horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}
    >
      {CATEGORIES.map(({ key, name }) => (
        <Chip key={key} label={name} selected={key === selected} onPress={() => onSelect(key)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  composer: { gap: 10 },
  row: { justifyContent: 'center' },
  input: { minHeight: 58, borderRadius: 29, borderWidth: 2.5, borderColor: color.violet, paddingStart: 22, paddingEnd: 62, fontSize: 19 },
  add: {
    position: 'absolute', end: 7, width: 44, height: 44, borderRadius: 22, backgroundColor: color.violet,
    alignItems: 'center', justifyContent: 'center',
  },
  details: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { gap: 8, paddingVertical: 2 },
});
