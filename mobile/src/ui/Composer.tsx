import { amountOf, withAmount } from '@prismart/match';
import type { Amount } from '@prismart/match';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { itemText, shownItem, written } from '../list/amounts.ts';
import { CATEGORIES, category, guessCategory, sameName } from '../list/categories.ts';
import type { Item } from '../list/list.ts';
import { splitItems, splitQuantity } from '../list/quantity.ts';
import { usual } from '../list/usual.ts';
import type { Usual } from '../list/usual.ts';
import type { Purchase } from '../runout/suggest.ts';
import { AmountPicker } from './AmountPicker.tsx';
import { Chip, Field, Icon, Txt } from './basics.tsx';
import type { FieldRef } from './basics.tsx';
import { color } from './theme.ts';

const ADDED_MS = 6000;
/** In a browser the field loses focus before a tap on a chip counts, so the chips outlive it by a moment. */
const BLUR_MS = 200;

type Props = {
  known: Item[];
  /** What was bought before, to offer again. */
  purchases: Purchase[];
  /** Whether it was added. If not, the list says why. */
  onAdd: (item: Pick<Item, 'name' | 'quantity' | 'category'>) => boolean;
  onWriting: (writing: boolean) => void;
};

export function Composer({ known, purchases, onAdd, onWriting }: Props) {
  const input = useRef<FieldRef>(null);
  const [text, setText] = useState('');
  /** null: as written in the text, or the usual. */
  const [picked, setPicked] = useState<Pick<Amount, 'unit' | 'value'> | null>(null);
  const [added, setAdded] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(''), ADDED_MS);
    return () => clearTimeout(timer);
  }, [added]);

  const [focused, setFocused] = useState(false);
  const blur = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(blur.current), []);
  const focus = (on: boolean) => {
    onWriting(on);
    clearTimeout(blur.current);
    if (on) setFocused(true);
    else blur.current = setTimeout(() => setFocused(false), BLUR_MS);
  };

  const parts = splitItems(text);
  const several = parts.length > 1;
  const first = written(parts[0] ?? '', purchases);
  const { title } = amountOf(first);
  // While the name is still being written, the unit that was picked may stop fitting it.
  const item = picked && amountOf(first).units.includes(picked.unit) ? withAmount(title, picked) : first;
  const { name } = item;
  const { note } = shownItem(item);
  const typing = parts.length > 0;
  const key = chosen ?? guessCategory(name, known);
  const offered = useMemo(
    () => (several || !(typing || focused) ? [] : usual(purchases, known, title)), [purchases, known, title, several, typing, focused],
  );

  function put(items: Pick<Item, 'name' | 'quantity' | 'category'>[]) {
    const fresh = items.filter((item, i) => items.findIndex((other) => sameName(other.name, item.name)) === i);
    const done = fresh.filter(onAdd).map((item) => itemText(item));
    if (done.length) {
      const said = `${done.length === 1 ? 'נוסף' : 'נוספו'}: ${done.join(', ')}`;
      setAdded(said);
      AccessibilityInfo.announceForAccessibility(said);
    }
    setText('');
    setPicked(null);
    setChosen(null);
    setChoosing(false);
  }
  function add() {
    if (!typing) return input.current?.focus();
    if (!several) return put([{ ...item, category: key }]);
    put(parts.map((part) => {
      const one = written(part, purchases);
      return { ...one, category: guessCategory(one.name, known) };
    }));
  }
  /** As it was bought last, unless another amount was written or picked. */
  const again = (item: Usual) => {
    const own = amountOf({ name: item.name, quantity: 1 });
    const said = picked ?? (splitQuantity(parts[0] ?? '').quantity !== null ? amountOf(first) : null);
    const same = said && own.units.includes(said.unit) ? withAmount(own.title, said) : { name: item.name, quantity: said?.unit === 'count' ? said.value : 1 };
    put([{ ...same, category: item.category }]);
  };

  return (
    <View style={styles.composer}>
      <View style={styles.row}>
        <Field
          ref={input} value={text} onChangeText={(next) => { setText(next); setAdded(''); if (!next) setPicked(null); }}
          onFocus={() => focus(true)} onBlur={() => focus(false)} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done"
          placeholder="מה חסר?" accessibilityLabel="שם המוצר" maxLength={1000} style={styles.input}
        />
        <Pressable
          accessibilityRole="button" accessibilityLabel="הוספה לרשימה" onPress={add}
          style={({ pressed }) => [styles.add, pressed && { opacity: 0.6 }]}
        >
          <Icon name="plus" tint={color.card} size={26} />
        </Pressable>
      </View>
      {offered.length > 0 && (
        <View style={styles.usual}>
          {offered.map((item) => (
            <Chip key={item.name} label={itemText({ name: item.name, quantity: 1 })} accessibilityLabel={`להוסיף שוב: ${item.name}`} onPress={() => again(item)} />
          ))}
        </View>
      )}
      {several && (
        <View style={styles.details}>
          <Txt accessibilityLiveRegion="polite" style={styles.added}>{`${parts.length} מוצרים יתווספו לרשימה`}</Txt>
        </View>
      )}
      {typing && !several && (
        <View style={[styles.details, styles.wrap]}>
          <Chip label={category(key).name} selected={choosing} onPress={() => setChoosing(!choosing)} />
          <AmountPicker amount={amountOf(item)} onChange={setPicked} />
          {note !== '' && <Txt style={styles.note}>{note}</Txt>}
        </View>
      )}
      {/* Items are sorted by category, so a new one may land out of sight. This also keeps the page from jumping. */}
      {!typing && added !== '' && (
        <View style={styles.details}>
          <Txt numberOfLines={1} style={styles.added}>{added}</Txt>
        </View>
      )}
      {typing && !several && choosing && (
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
  wrap: { flexWrap: 'wrap', gap: 8 },
  note: { width: '100%', fontSize: 15, lineHeight: 20, color: color.muted },
  usual: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  added: { flex: 1, color: color.muted, fontSize: 16 },
  chips: { gap: 8, paddingVertical: 2 },
});
