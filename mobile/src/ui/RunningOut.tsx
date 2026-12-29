import * as Crypto from 'expo-crypto';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { itemText } from '../list/amounts.ts';
import { addItem, removeItems, view } from '../list/list.ts';
import type { Item } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import { dismissals } from '../runout/history.ts';
import type { HistoryStore } from '../runout/store.ts';
import { suggest } from '../runout/suggest.ts';
import type { Suggestion } from '../runout/suggest.ts';
import { Button, Txt } from './basics.tsx';
import { color } from './theme.ts';

type Props = {
  list: ListStore;
  history: HistoryStore;
  /** What the list shows. */
  open: Item[];
  most: number;
  onBar: (bar: { text: string; action: string; run: () => void }) => void;
};

/** A line for each product that is probably about to run out. Nothing at all when there is none. */
export function RunningOut({ list, history, open, most, onBar }: Props) {
  const past = useSyncExternalStore(history.subscribe, history.get, history.get);
  const now = useOpened();
  const names = open.filter((item) => item.bought === null).map((item) => item.name).join('\n');
  const found = useMemo(
    // What was bought since the app was opened counts too, so the time is never before the last purchase.
    () => suggest({
      purchases: past.purchases, dismissals: dismissals(past), open: names.split('\n'),
      now: Math.max(now, past.purchases.at(-1)?.at ?? 0),
    }),
    [past, names, now],
  );
  if (!found.length) return null;

  const add = ({ name, quantity, category }: Suggestion) => {
    const id = Crypto.randomUUID();
    list.change((state) => addItem(state, id, Date.now(), { name, quantity, category }));
    onBar({
      text: `נוסף: ${itemText({ name, quantity })}`,
      action: 'ביטול',
      run: () => list.change((state) => removeItems(state, view(state).items.filter((item) => item.id === id), Date.now())),
    });
  };
  const dismiss = ({ name }: Suggestion) => {
    const id = Crypto.randomUUID();
    history.dismiss(id, name);
    onBar({ text: `עוד יש: ${name}`, action: 'ביטול', run: () => history.undismiss(id) });
  };

  return (
    <View>
      {found.slice(0, most).map((one) => (
        <View key={one.key} style={styles.line}>
          <Txt numberOfLines={2} style={styles.text}>
            <Txt style={styles.quiet}>כנראה נגמר: </Txt>
            {itemText(one)}
          </Txt>
          <Button label="עוד יש" tone="plain" accessibilityLabel={`עוד יש: ${one.name}`} textStyle={styles.no} style={styles.button} onPress={() => dismiss(one)} />
          <Button label="להוסיף" tone="plain" accessibilityLabel={`להוסיף לרשימה: ${one.name}`} style={styles.button} onPress={() => add(one)} />
        </View>
      ))}
    </View>
  );
}

/** When the app was last opened. The lines are worked out then, and do not move about by themselves while it is in use. */
function useOpened(): number {
  const [at, setAt] = useState(Date.now);
  useEffect(() => {
    const active = AppState.addEventListener('change', (state) => { if (state === 'active') setAt(Date.now()); });
    return () => active.remove();
  }, []);
  return at;
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  text: { flex: 1, minWidth: 0 },
  quiet: { color: color.muted },
  no: { color: color.muted },
  button: { paddingHorizontal: 10 },
});
