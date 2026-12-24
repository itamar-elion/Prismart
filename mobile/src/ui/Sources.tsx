import { useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { exampleShop } from '../list/categories.ts';
import { shops as namedShops } from '../list/groups.ts';
import { setPlace, view } from '../list/list.ts';
import { sources, SUPERMARKET } from '../list/places.ts';
import type { ListStore } from '../list/store.ts';
import type { Nearby } from '../nearby/useNearby.ts';
import { Field, Icon, Txt } from './basics.tsx';
import { PlacePicker } from './PlacePicker.tsx';
import { color, placeColor } from './theme.ts';

/** Where each category is bought: the list's own rules, so a change here moves the items there. */
export function Sources({ list, nearby }: { list: ListStore; nearby: Nearby | null }) {
  const { state } = useSyncExternalStore(list.subscribe, list.get, list.get);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const { places } = view(state);
  const shops = namedShops(places);
  const found = sources(places, query);
  return (
    <View>
      <Field
        value={query} onChangeText={(text) => { setQuery(text); setOpen(null); }} maxLength={60} returnKeyType="search" autoCorrect={false}
        placeholder="חיפוש קטגוריה או חנות" accessibilityLabel="חיפוש קטגוריה או חנות"
      />
      {found.length === 0 && <Txt accessibilityLiveRegion="polite" style={styles.none}>לא נמצאה קטגוריה או חנות כזאת.</Txt>}
      {found.map(({ key, name, place }) => {
        const isOpen = open === key;
        return (
          <View key={key}>
            <Pressable
              accessibilityRole="button" aria-expanded={isOpen} accessibilityLabel={`${name}: ${place ?? SUPERMARKET}. שינוי`}
              onPress={() => setOpen(isOpen ? null : key)} style={styles.row}
            >
              <Txt style={styles.name}>{name}</Txt>
              <Txt numberOfLines={1} style={[styles.place, { color: placeColor(place, shops) }]}>{place ?? SUPERMARKET}</Txt>
              <Icon name={isOpen ? 'up' : 'down'} tint={color.muted} size={18} />
            </Pressable>
            {isOpen && (
              <View style={styles.picker}>
                <PlacePicker
                  category={key} shops={shops} nearby={nearby} place={place} example={exampleShop(key)}
                  onChoose={(next) => list.change((now) => setPlace(now, key, next, Date.now()))}
                />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  none: { paddingTop: 12, color: color.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  name: { flex: 1, minWidth: 0 },
  place: { maxWidth: '50%', fontSize: 16 },
  picker: { paddingBottom: 12 },
});
