import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CATEGORIES, category, guessCategory } from '../list/categories.ts';
import type { Item } from '../list/list.ts';
import { splitQuantity } from '../list/quantity.ts';
import { Chip, Field, Icon, Stepper, Txt } from './basics.tsx';
import type { FieldRef } from './basics.tsx';
import { color } from './theme.ts';

const ADDED_MS = 6000;

type Props = {
  known: Item[];
  /** Whether it was added. If not, the list says why. */
  onAdd: (item: Pick<Item, 'name' | 'quantity' | 'category'>) => boolean;
  onWriting: (writing: boolean) => void;
};

export function Composer({ known, onAdd, onWriting }: Props) {
  const input = useRef<FieldRef>(null);
  const [text, setText] = useState('');
  /** null: as written in the text, or one. */
  const [picked, setPicked] = useState<number | null>(null);
  const [added, setAdded] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(''), ADDED_MS);
    return () => clearTimeout(timer);
  }, [added]);

  const written = splitQuantity(text);
  const { name } = written;
  const quantity = picked ?? written.quantity ?? 1;
  const typing = name.trim() !== '';
  const key = chosen ?? guessCategory(name, known);

  function add() {
    if (!typing) return input.current?.focus();
    if (onAdd({ name, quantity, category: key })) {
      setAdded(quantity === 1 ? name.trim() : `${name.trim()} ×${quantity}`);
      AccessibilityInfo.announceForAccessibility(`נוסף: ${name.trim()}`);
    }
    setText('');
    setPicked(null);
    setChosen(null);
    setChoosing(false);
  }

  return (
    <View style={styles.composer}>
      <View style={styles.row}>
        <Field
          ref={input} value={text} onChangeText={(next) => { setText(next); setAdded(''); if (!next) setPicked(null); }}
          onFocus={() => onWriting(true)} onBlur={() => onWriting(false)} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done"
          placeholder="מה חסר?" accessibilityLabel="שם המוצר" maxLength={200} style={styles.input}
        />
        <Pressable
          accessibilityRole="button" accessibilityLabel="הוספה לרשימה" onPress={add}
          style={({ pressed }) => [styles.add, pressed && { opacity: 0.6 }]}
        >
          <Icon name="plus" tint={color.card} size={26} />
        </Pressable>
      </View>
      {typing && (
        <View style={styles.details}>
          <Chip label={category(key).name} selected={choosing} onPress={() => setChoosing(!choosing)} />
          <Stepper value={quantity} onChange={setPicked} />
        </View>
      )}
      {/* Items are sorted by category, so a new one may land out of sight. This also keeps the page from jumping. */}
      {!typing && added !== '' && (
        <View style={styles.details}>
          <Txt numberOfLines={1} style={styles.added}>{`נוסף: ${added}`}</Txt>
        </View>
      )}
      {typing && choosing && (
        <CategoryChips selected={key} onSelect={(next) => { setChosen(next); setChoosing(false); }} />
      )}
    </View>
  );
}

export function CategoryChips({ selected, onSelect }: { selected: string; onSelect: (key: string) => void }) {
  // The chosen one opens in sight, at the start; choosing another doesn't move them under the finger.
  const [first] = useState(selected);
  const ordered = [...CATEGORIES].sort((a, b) => Number(b.key === first) - Number(a.key === first));
  return (
    <ScrollView
      horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}
    >
      {ordered.map(({ key, name }) => (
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
  details: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 },
  added: { flex: 1, color: color.muted, fontSize: 16 },
  chips: { gap: 8, paddingVertical: 2 },
});
