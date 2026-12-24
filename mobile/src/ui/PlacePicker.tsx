import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, Field } from './basics.tsx';

type Props = {
  shops: string[];
  /** undefined: nothing chosen yet. */
  place?: string | null;
  /** An example of a shop name, for the category in question. */
  example?: string;
  onChoose: (place: string | null) => void;
};

/** "In the supermarket" or one named shop. */
export function PlacePicker({ shops, place, example = 'המעדנייה', onChoose }: Props) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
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
      {/* Suggestions of places nearby belong here, for every place where a shop is chosen. */}
      {naming && (
        <View style={styles.row}>
          <Field
            autoFocus value={name} onChangeText={setName} onSubmitEditing={save} maxLength={60} returnKeyType="done"
            placeholder={`למשל: ${example}`} accessibilityLabel="שם החנות" style={styles.field}
          />
          <Button label="שמירה" disabled={!name.trim()} onPress={save} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  field: { flex: 1, minWidth: 0 },
});
