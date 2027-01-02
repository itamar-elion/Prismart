import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { groups } from '../list/groups.ts';
import type { Snapshot } from '../list/list.ts';
import { isAway } from '../settings/settings.ts';
import type { Away, Trip as Split } from '../settings/settings.ts';
import { products, shopName } from '../shop/text.ts';
import { recentShops } from '../trips/shopping.ts';
import type { Trip, TripShop } from '../trips/trips.ts';
import { findBranches } from '../trips/useBranches.ts';
import type { Branch } from '../trips/useBranches.ts';
import { Button, Field, Icon, Txt } from './basics.tsx';
import { color, font } from './theme.ts';

const MOST_RECENT = 4;
const MOST_FOUND = 8;

type Props = {
  snapshot: Snapshot;
  split: Split | null;
  trips: Trip[];
  branches: Branch[];
  away: Away[];
  /** The last trip, while there may still be something to add to it. */
  last: { title: string; details: string; onOpen: () => void } | null;
  onChoose: (shop: TripShop) => void;
  /** null: nothing to look back at while a shopping goes on. */
  onPast: (() => void) | null;
  onReceipt: (() => void) | null;
};

const toShop = (branch: Branch): TripShop => ({ id: branch.id, chain: branch.chain, name: shopName(branch) });

/** "Which shop are you in?" The likely answers come first, and the rest are a search away. */
export function ShopPicker({ snapshot, split, trips, branches, away, last, onChoose, onPast, onReceipt }: Props) {
  const [query, setQuery] = useState('');
  const insets = useSafeAreaInsets();
  const waiting = groups(snapshot, split);
  const own = waiting.filter(({ place }) => place !== null);
  const supermarket = waiting.filter(({ place }) => place === null);
  const byName = new Map(branches.map((branch) => [shopName(branch), branch]));

  const likely: { shop: TripShop; details: string }[] = [
    ...supermarket.flatMap(({ branch, items }) => (branch === undefined ? [] : [{
      shop: byName.has(branch) ? toShop(byName.get(branch)!) : { id: null, chain: null, name: branch },
      details: `לפי הפיצול שבחרתם, ${products(items.length)}`,
    }])),
    ...own.map(({ place, items }) => ({ shop: { id: null, chain: null, name: place! }, details: products(items.length) })),
  ];
  const recent = recentShops(trips, MOST_RECENT + likely.length)
    .filter(({ name }) => !likely.some(({ shop }) => shop.name === name)).slice(0, MOST_RECENT);

  const text = query.trim();
  const usable = branches.filter((branch) => !isAway(away, branch));
  // Someone who writes the name of a hidden branch is standing in it.
  const found = findBranches(text ? branches : usable, text);
  const row = (shop: TripShop, details: string) => (
    <Pressable
      key={shop.id ?? shop.name} accessibilityRole="button" onPress={() => onChoose(shop)}
      style={({ pressed }) => [styles.shop, pressed && { opacity: 0.5 }]}
    >
      <View style={styles.what}>
        <Txt style={styles.name}>{shop.name}</Txt>
        {details !== '' && <Txt style={styles.hint}>{details}</Txt>}
      </View>
      <Icon name="forward" tint={color.muted} size={18} />
    </Pressable>
  );

  return (
    <ScrollView
      style={styles.screen} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 30 }]}
    >
      <Txt accessibilityRole="header" style={styles.title}>באיזו חנות אתם?</Txt>
      {last && !text && (
        <View style={styles.last}>
          <View style={styles.what}>
            <Txt style={styles.name}>{last.title}</Txt>
            <Txt style={styles.hint}>{last.details}</Txt>
          </View>
          <Button label="לפתוח" tone="plain" accessibilityLabel={`לפתוח את ${last.title}`} style={styles.open} onPress={last.onOpen} />
        </View>
      )}
      {!text && (onPast || onReceipt) && (
        <View style={styles.past}>
          {onPast && <Button label="קניות קודמות" tone="pale" style={styles.grow} onPress={onPast} />}
          {onReceipt && <Button label="קנייה מקבלה" tone="pale" style={styles.grow} onPress={onReceipt} />}
        </View>
      )}
      <Field
        value={query} onChangeText={setQuery} placeholder="חיפוש לפי רשת, סניף או רחוב" accessibilityLabel="חיפוש חנות"
        maxLength={60} returnKeyType="search"
      />
      {!text && likely.length > 0 && <Shops title="לפי הרשימה">{likely.map(({ shop, details }) => row(shop, details))}</Shops>}
      {!text && recent.length > 0 && <Shops title="קניתם לאחרונה">{recent.map((shop) => row(shop, ''))}</Shops>}
      {found.length > 0 && (
        <Shops title={text ? 'מה שמצאנו' : 'סניפים'}>
          {found.slice(0, MOST_FOUND).map((branch) => row(toShop(branch), branch.address))}
          {found.length > MOST_FOUND && <Txt style={[styles.hint, styles.more]}>{`ועוד ${found.length - MOST_FOUND}. אפשר לכתוב למעלה עוד מילה מהשם או מהכתובת.`}</Txt>}
        </Shops>
      )}
      {text !== '' && (
        <Button label={`לקנות ב״${text}״`} tone={found.length ? 'plain' : 'full'} onPress={() => onChoose({ id: null, chain: null, name: text })} />
      )}
      {!text && !branches.length && !likely.length && (
        <Txt style={styles.hint}>כותבים למעלה את שם החנות, והרשימה מסתדרת לפי מחלקות.</Txt>
      )}
    </ScrollView>
  );
}

function Shops({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Txt accessibilityRole="header" style={styles.groupTitle}>{title}</Txt>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 16, paddingHorizontal: 18 },
  title: { fontFamily: font.title, fontSize: 30, lineHeight: 40, minHeight: 48 },
  last: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, backgroundColor: color.violetPale },
  open: { paddingHorizontal: 8 },
  past: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  grow: { flexGrow: 1 },
  group: { gap: 6 },
  groupTitle: { fontFamily: font.title, fontSize: 19, lineHeight: 26 },
  card: { backgroundColor: color.card, borderRadius: 18, paddingVertical: 4 },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8 },
  what: { flex: 1, minWidth: 0 },
  name: { fontFamily: font.label, fontSize: 18 },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  more: { paddingHorizontal: 16, paddingVertical: 8 },
});
