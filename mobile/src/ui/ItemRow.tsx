import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { category, exampleShop } from '../list/categories.ts';
import type { Item } from '../list/list.ts';
import type { Nearby } from '../nearby/useNearby.ts';
import { Button, Field, Icon, Stepper, Txt } from './basics.tsx';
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
  label?: string;
  /** Choosing that product, when there are prices to choose from. */
  product?: ReactNode;
  onToggle: () => void;
  onTick: () => void;
  onEdit: (fields: Partial<Pick<Item, 'name' | 'quantity' | 'category'>>) => void;
  onPlace: (place: string | null) => void;
  onRemove: () => void;
};

export function ItemRow({ item, tint, place, shops, nearby, open, label, product, onToggle, onTick, onEdit, onPlace, onRemove }: Props) {
  const bought = item.bought !== null;
  const amount = item.quantity === 1 ? '' : `, כמות ${item.quantity}`;
  return (
    <View>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="checkbox" aria-checked={bought} accessibilityLabel={item.name + amount + (label && label !== item.name ? `, ${label}` : '')}
          onPress={onTick} style={styles.tick}
        >
          <View style={[styles.box, { borderColor: tint }, bought && { backgroundColor: tint }]}>
            {bought && <Icon name="check" tint={color.card} size={18} />}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button" accessibilityLabel={`עריכה: ${item.name}`} aria-expanded={open}
          onPress={onToggle} style={styles.name}
        >
          <View style={styles.what}>
            <Txt style={[styles.nameText, bought && styles.bought]}>{item.name}</Txt>
            {label && label !== item.name && !bought && !open && <Txt numberOfLines={1} style={styles.label}>{label}</Txt>}
          </View>
          {item.quantity !== 1 && <Txt style={styles.amount}>{`×${item.quantity}`}</Txt>}
          <Icon name={open ? 'up' : 'down'} tint={color.muted} size={18} />
        </Pressable>
      </View>
      {open && (
        <View style={styles.editor}>
          <View style={styles.line}>
            <NameField key={item.name} name={item.name} onSave={(name) => onEdit({ name })} />
            <Stepper value={item.quantity} onChange={(quantity) => onEdit({ quantity })} />
          </View>
          {product}
          <Sorting item={item} place={place} shops={shops} nearby={nearby} onEdit={onEdit} onPlace={onPlace} />
          <Button label="מחיקה" tone="plain" textStyle={{ color: color.danger }} style={styles.remove} onPress={onRemove} />
        </View>
      )}
    </View>
  );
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
    <Field value={text} onChangeText={setText} onBlur={save} maxLength={200} accessibilityLabel="שם המוצר" style={styles.field} />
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
  field: { flex: 1, minWidth: 0 },
  sorted: { flex: 1, fontSize: 16, lineHeight: 22 },
  change: { paddingHorizontal: 4 },
  question: { fontFamily: font.label, fontSize: 16 },
  scope: { fontSize: 15, lineHeight: 21, color: color.muted },
  remove: { alignSelf: 'flex-start', paddingHorizontal: 4 },
});
