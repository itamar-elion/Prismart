import { amountOf } from '@prismart/match';
import type { Choice, Match, Option, Options } from '@prismart/match';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Item } from '../list/list.ts';
import { optionText } from '../match/text.ts';
import type { Products } from '../match/products.ts';
import type { Question } from '../match/useProducts.ts';
import { Button, Txt } from './basics.tsx';
import { color, font } from './theme.ts';

type Choose = (choice: Choice | null) => void;

type QuestionProps = { question: Question; open: boolean; onOpen: (open: boolean) => void; onChoose: Choose };

/** Which product a name means. One line, so that the list stays in sight; once opened, it goes on to the next item. */
export function ProductQuestion({ question: { item, options }, open, onOpen, onChoose }: QuestionProps) {
  const title = `איזה מוצר הוא "${amountOf(item).title}" אצלכם?`;
  if (!open) {
    return (
      <Pressable
        accessibilityRole="button" accessibilityLabel={`${title} לבחירה`} aria-expanded={false} onPress={() => onOpen(true)}
        style={({ pressed }) => [styles.ask, pressed && { opacity: 0.6 }]}
      >
        <Txt numberOfLines={2} style={styles.askText}>{title}</Txt>
        <Txt style={styles.askAction}>לבחירה</Txt>
      </Pressable>
    );
  }
  return (
    <View style={styles.card}>
      <Txt accessibilityRole="header" style={styles.title}>{title}</Txt>
      <OptionList options={options} onChoose={onChoose} />
      <View style={styles.answers}>
        <Button label="לא לשאול על זה" tone="plain" style={styles.later} onPress={() => onChoose(null)} />
        <Button label="אחר כך" tone="plain" style={styles.later} onPress={() => onOpen(false)} />
      </View>
    </View>
  );
}

function OptionList({ options: { options, anyBrand }, chosen, onChoose }: { options: Options; chosen?: Choice | null; onChoose: Choose }) {
  const row = (option: Option, title: string) => {
    const { details, price } = optionText(option, title);
    const selected = chosen?.label === option.choice.label;
    return (
      <Pressable
        key={option.choice.label + option.choice.barcodes[0]} accessibilityRole="button" aria-selected={selected}
        accessibilityLabel={[title, details, price].filter(Boolean).join(', ')} onPress={() => onChoose(option.choice)}
        style={({ pressed }) => [styles.option, selected && styles.selected, pressed && { opacity: 0.6 }]}
      >
        <View style={styles.what}>
          <Txt numberOfLines={2} style={styles.name}>{title}</Txt>
          {details !== '' && <Txt numberOfLines={1} style={styles.details}>{details}</Txt>}
        </View>
        <Txt style={styles.price}>{price}</Txt>
      </Pressable>
    );
  };
  return (
    <View style={styles.options}>
      {options.map((option) => row(option, option.name))}
      {anyBrand && row(anyBrand, 'כל מותג')}
    </View>
  );
}

type LineProps = { products: Products; item: Item; match: Match | undefined; onChoose: Choose };

/** In an open item: the product it means, and a way to change it. */
export function ProductLine({ products, item, match, onChoose }: LineProps) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Options | 'failed' | null>(null);
  const { name, category } = item;

  useEffect(() => {
    if (!open) return;
    let current = true;
    setFound(null);
    products.optionsFor({ name, category }).then(
      (options) => { if (current) setFound(options); }, () => { if (current) setFound('failed'); });
    return () => { current = false; };
  }, [open, products, name, category]);

  const choose = (choice: Choice | null) => {
    onChoose(choice);
    setOpen(false);
  };
  const chosen = match?.choice;
  return (
    <View style={styles.line}>
      <View style={styles.head}>
        <Txt style={styles.current}>{chosen?.label ?? 'עוד לא נבחר מוצר, אז אין לו מחיר.'}</Txt>
        <Button
          label={open ? 'סגירה' : chosen ? 'שינוי' : 'בחירת מוצר'} tone="plain" aria-expanded={open} style={styles.change}
          accessibilityLabel={open ? 'סגירת בחירת המוצר' : chosen ? 'שינוי המוצר' : 'בחירת מוצר'} onPress={() => setOpen(!open)}
        />
      </View>
      {open && found === null && <Txt style={styles.details}>מחפשים…</Txt>}
      {open && found === 'failed' && <Txt style={styles.details}>אין חיבור כרגע. אפשר לסגור ולנסות שוב.</Txt>}
      {open && found && found !== 'failed' && (
        <>
          {found.options.length ? <OptionList options={found} chosen={chosen} onChoose={choose} />
            : <Txt style={styles.details}>לא נמצא מוצר בשם הזה.</Txt>}
          {chosen && <Button label="בלי מוצר" tone="plain" style={styles.later} onPress={() => choose(null)} />}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16, paddingBottom: 6, borderRadius: 18, backgroundColor: color.violetPale },
  ask: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18,
    backgroundColor: color.violetPale,
  },
  askText: { flex: 1, minWidth: 0 },
  askAction: { fontFamily: font.label, color: color.violet },
  answers: { flexDirection: 'row', justifyContent: 'space-between' },
  title: { fontFamily: font.label, fontSize: 18 },
  options: { gap: 8 },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14,
    borderWidth: 1.5, borderColor: color.line, backgroundColor: color.card,
  },
  selected: { borderColor: color.violet },
  what: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, lineHeight: 21 },
  details: { fontSize: 15, lineHeight: 20, color: color.muted },
  price: { maxWidth: 104, fontFamily: font.label, fontSize: 15, lineHeight: 20, color: color.violet },
  later: { alignSelf: 'flex-start', paddingHorizontal: 4 },
  line: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  current: { flex: 1, fontSize: 16, lineHeight: 22 },
  change: { paddingHorizontal: 4 },
});
