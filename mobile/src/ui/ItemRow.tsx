import { amountOf, renamed, withAmount } from '@prismart/match';
import type { Choice } from '@prismart/match';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { shownItem } from '../list/amounts.ts';
import { category, exampleShop } from '../list/categories.ts';
import type { Item } from '../list/list.ts';
import type { Nearby } from '../nearby/useNearby.ts';
import { AmountPicker } from './AmountPicker.tsx';
import { Button, Field, Icon, Txt } from './basics.tsx';
import { CategoryChips } from './Composer.tsx';
import { PlacePicker } from './PlacePicker.tsx';
import { color, font } from './theme.ts';

type Props = {
  item: Item;
  tint: string;
  place: string | null;
  shops: string[];
  nearby: Nearby | null;
  open: boolean;
  /** The product chosen for it, so that whoever shops takes the right one. */
  choice?: Choice | null;
  /** Choosing that product, when there are prices to choose from. */
  product?: ReactNode;
  onToggle: () => void;
  onTick: () => void;
  onEdit: (fields: Partial<Pick<Item, 'name' | 'quantity' | 'category'>>) => void;
  onPlace: (place: string | null) => void;
  onRemove: () => void;
};

export function ItemRow({ item, tint, place, shops, nearby, open, choice, product, onToggle, onTick, onEdit, onPlace, onRemove }: Props) {
  const bought = item.bought !== null;
  const { title, amount, note } = shownItem(item, choice);
  const label = choice && choice.label !== title ? choice.label : '';
  const small = [note, label].filter(Boolean).join(' · ');
  return (
    <View>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="checkbox" aria-checked={bought} accessibilityLabel={[title, amount.replace('×', 'כמות '), note, label].filter(Boolean).join(', ')}
          onPress={onTick} style={styles.tick}
        >
          <View style={[styles.box, { borderColor: tint }, bought && { backgroundColor: tint }]}>
            {bought && <Icon name="check" tint={color.card} size={18} />}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button" accessibilityLabel={`עריכה: ${title}`} aria-expanded={open}
          onPress={onToggle} style={styles.name}
        >
          <View style={styles.what}>
            <Txt style={[styles.nameText, bought && styles.bought]}>{title}</Txt>
            {small !== '' && !bought && !open && <Txt numberOfLines={note && label ? 2 : 1} style={styles.label}>{small}</Txt>}
          </View>
          {amount !== '' && <Txt style={styles.amount}>{amount}</Txt>}
          <Icon name={open ? 'up' : 'down'} tint={color.muted} size={18} />
        </Pressable>
      </View>
      {open && (
        <View style={styles.editor}>
          <NameField key={title} name={title} onSave={(name) => onEdit(renamed(item, name, choice))} />
          <View style={styles.amounts}>
            <AmountPicker amount={amountOf(item, choice)} onChange={(next) => onEdit(changed(item, withAmount(title, next)))} />
            {note !== '' && <Txt style={styles.note}>{note}</Txt>}
          </View>
          {product}
          <Sorting item={item} place={place} shops={shops} nearby={nearby} onEdit={onEdit} onPlace={onPlace} />
          <Button label="מחיקה" tone="plain" textStyle={{ color: color.danger }} style={styles.remove} onPress={onRemove} />
        </View>
      )}
    </View>
  );
}

/** Only what is different, so that a change of the amount doesn't undo a new name from another phone. */
function changed(item: Item, next: Pick<Item, 'name' | 'quantity'>): Partial<Pick<Item, 'name' | 'quantity'>> {
  return { ...(next.name !== item.name && { name: next.name }), ...(next.quantity !== item.quantity && { quantity: next.quantity }) };
}

type SortingProps = Pick<Props, 'item' | 'place' | 'shops' | 'nearby' | 'onEdit' | 'onPlace'>;

/** Where the item belongs. It is guessed and rarely changed, so it is one line until someone wants to. */
function Sorting({ item, place, shops, nearby, onEdit, onPlace }: SortingProps) {
  const [open, setOpen] = useState(false);
  const { key, name } = category(item.category);
  return (
    <>
      <View style={styles.line}>
        <Txt style={styles.sorted}>{`${name} · ${place ?? 'סופר'}`}</Txt>
        <Button
          label={open ? 'סגירה' : 'שינוי'} tone="plain" aria-expanded={open} style={styles.change}
          accessibilityLabel={open ? 'סגירת הקטגוריה והמקום' : 'שינוי הקטגוריה או המקום'} onPress={() => setOpen(!open)}
        />
      </View>
      {open && (
        <>
          <CategoryChips selected={key} onSelect={(next) => onEdit({ category: next })} />
          <Txt style={styles.question}>{`איפה קונים ${name}?`}</Txt>
          <PlacePicker
            key={item.category} category={item.category} shops={shops} nearby={nearby} place={place}
            example={exampleShop(item.category)} onChoose={onPlace}
          />
          <Txt style={styles.scope}>הבחירה חלה על כל המוצרים בקטגוריה.</Txt>
        </>
      )}
    </>
  );
}

function NameField({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(name);
  const save = () => {
    const next = text.trim();
    if (!next) setText(name);
    else if (next !== name) onSave(next);
  };
  return (
    <Field value={text} onChangeText={setText} onBlur={save} maxLength={200} accessibilityLabel="שם המוצר" />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch', minHeight: 52 },
  tick: { width: 54, alignItems: 'center', justifyContent: 'center' },
  box: { width: 27, height: 27, borderRadius: 14, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingEnd: 14, paddingVertical: 8 },
  what: { flex: 1, minWidth: 0 },
  nameText: { fontSize: 18 },
  label: { fontSize: 15, lineHeight: 20, color: color.muted },
  bought: { color: color.muted, textDecorationLine: 'line-through' },
  amount: { fontFamily: font.label, color: color.violet },
  editor: { gap: 12, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  amounts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  note: { fontSize: 15, lineHeight: 20, color: color.muted },
  sorted: { flex: 1, fontSize: 16, lineHeight: 22 },
  change: { paddingHorizontal: 4 },
  question: { fontFamily: font.label, fontSize: 16 },
  scope: { fontSize: 15, lineHeight: 21, color: color.muted },
  remove: { alignSelf: 'flex-start', paddingHorizontal: 4 },
});
