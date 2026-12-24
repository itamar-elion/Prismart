import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Nearby } from '../nearby/useNearby.ts';
import { Button, Chip, Field } from './basics.tsx';
import { NearbyPlaces } from './NearbyPlaces.tsx';

type Props = {
  category: string;
  shops: string[];
  /** null: there is nowhere to look for shops. */
  nearby: Nearby | null;
  /** undefined: nothing chosen yet. */
  place?: string | null;
  /** An example of a shop name, for the category in question. */
  example?: string;
  onChoose: (place: string | null) => void;
};

/** "In the supermarket" or one named shop. */
export function PlacePicker({ category, shops, nearby, place, example = 'המעדנייה', onChoose }: Props) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  // Offered by itself only to whoever was never asked. After that, on request.
  const [looking, setLooking] = useState(place === undefined);
  const around = nearby?.has(category) ? nearby : null;
  const save = () => {
    if (!name.trim()) return;
    onChoose(name);
    setNaming(false);
    setName('');
  };

  return (
    <View style={styles.picker}>
      <View style={styles.chips}>
        <Chip label="בסופר" selected={place === null} onPress={() => { setNaming(false); onChoose(null); }} />
        {shops.map((shop) => (
          <Chip key={shop} label={shop} selected={place === shop} onPress={() => { setNaming(false); onChoose(shop); }} />
        ))}
        <Chip label={shops.length ? 'חנות אחרת' : 'בחנות קבועה'} selected={naming} onPress={() => setNaming(!naming)} />
      </View>
      {naming && (
        <View style={styles.row}>
          <Field
            autoFocus value={name} onChangeText={setName} onSubmitEditing={save} maxLength={60} returnKeyType="done"
            placeholder={`למשל: ${example}`} accessibilityLabel="שם החנות" style={styles.field}
          />
          <Button label="שמירה" disabled={!name.trim()} onPress={save} />
        </View>
      )}
      {around && place !== undefined && (
        <Button
          label={looking ? 'סגירת המקומות בסביבה' : place ? 'מקומות אחרים בסביבה' : 'מקומות בסביבה'} tone="plain"
          aria-expanded={looking} style={styles.look} onPress={() => setLooking(!looking)}
        />
      )}
      {around && looking && (
        <NearbyPlaces
          nearby={around} category={category} place={place}
          onChoose={(shop) => { setNaming(false); setLooking(false); onChoose(shop); }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  field: { flex: 1, minWidth: 0 },
  look: { alignSelf: 'flex-start', paddingHorizontal: 4 },
});
