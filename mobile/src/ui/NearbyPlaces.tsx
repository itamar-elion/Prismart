import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { placeText } from '../nearby/places.ts';
import type { Suggestions } from '../nearby/places.ts';
import type { Nearby } from '../nearby/useNearby.ts';
import { Button, Txt } from './basics.tsx';
import { color } from './theme.ts';

type Props = { nearby: Nearby; category: string; place?: string | null; onChoose: (place: string) => void };

/** A few good shops for a category. The one that is chosen becomes the regular one. */
export function NearbyPlaces({ nearby, category, place, onChoose }: Props) {
  const [found, setFound] = useState<Suggestions | 'failed' | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let current = true;
    setFound(null);
    nearby.suggest(category).then(
      (answer) => { if (current) setFound(answer); }, () => { if (current) setFound('failed'); });
    return () => { current = false; };
  }, [nearby, category, tries]);

  if (found === null) return <Txt style={styles.note}>מחפשים מקומות בסביבה…</Txt>;
  if (found === 'failed') {
    return (
      <View style={styles.failed}>
        <Txt style={[styles.note, { flex: 1 }]}>לא הצלחנו לחפש מקומות בסביבה.</Txt>
        <Button label="לנסות שוב" tone="plain" style={styles.again} onPress={() => setTries(tries + 1)} />
      </View>
    );
  }
  if (found.kind === 'noArea') return <Txt style={styles.note}>כדי שנציע מקומות בסביבה, צריך לכתוב בהגדרות מה האזור שלכם.</Txt>;
  if (found.kind === 'unknownArea') return <Txt style={styles.note}>לא מצאנו את האזור שכתוב בהגדרות. כדאי לנסות שם של שכונה או עיר.</Txt>;

  const { places, unknownKosher } = found;
  return (
    <View style={styles.places}>
      <Txt style={styles.note}>{places.length ? 'מקומות טובים בסביבה:' : 'לא מצאנו מקום מתאים בסביבה.'}</Txt>
      {places.map((one) => {
        const details = placeText(one);
        const chosen = one.name === place;
        return (
          <Pressable
            key={one.id} accessibilityRole="button" aria-selected={chosen} accessibilityLabel={`${one.name}, ${details}`}
            onPress={() => onChoose(one.name)}
            style={({ pressed }) => [styles.place, chosen && styles.chosen, pressed && { opacity: 0.6 }]}
          >
            <Txt numberOfLines={2} style={styles.name}>{one.name}</Txt>
            <Txt style={styles.note}>{details}</Txt>
          </Pressable>
        );
      })}
      {unknownKosher && <Txt style={styles.note}>מקומות שלא ידוע אם הם כשרים לא מוצגים.</Txt>}
      {places.length > 0 && <Txt style={styles.note}>{nearby.credit}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({
  places: { gap: 8 },
  place: {
    minHeight: 56, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1.5,
    borderColor: color.line, backgroundColor: color.card,
  },
  chosen: { borderColor: color.violet },
  name: { fontSize: 16, lineHeight: 21 },
  note: { fontSize: 15, lineHeight: 21, color: color.muted },
  failed: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  again: { paddingHorizontal: 4 },
});
