import * as Crypto from 'expo-crypto';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import { setMatch, view } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import type { HistoryStore } from '../runout/store.ts';
import { learnPurchase, recordPurchase } from '../trips/purchase.ts';
import type { Paid } from '../trips/purchase.ts';
import type { Reader } from '../trips/reader.ts';
import type { Trip } from '../trips/trips.ts';
import type { Branch } from '../trips/useBranches.ts';
import type { TripsStore } from '../trips/useTrips.ts';
import { FromReceipt } from './FromReceipt.tsx';
import { PastScreen, PastTrip } from './Past.tsx';

/** What is open above a tab, one on top of the other. `into`: the purchase that gets its products from the receipt. */
export type Past = { kind: 'all' } | { kind: 'trip'; id: string } | { kind: 'receipt'; into: string | null };

type Props = {
  list: ListStore;
  trips: TripsStore;
  finished: Trip[];
  branches: Branch[];
  reader: Reader | null;
  history: HistoryStore | null;
  past: Past[];
  onPast: (next: (past: Past[]) => Past[]) => void;
};

/** The purchases that were made: all of them, one of them, and one more from its receipt. */
export function PastScreens({ list, trips, finished, branches, reader, history, past, onPast }: Props) {
  const snapshot = view(useSyncExternalStore(list.subscribe, list.get, list.get).state);
  const open = (next: Past) => onPast((all) => [...all, next]);
  const find = (id: string) => finished.find((trip) => trip.id === id);

  const save = (paid: Paid, into: Trip | null) => {
    const id = into?.id ?? Crypto.randomUUID();
    const at = into?.finishedAt ?? paid.at;
    const now = Date.now();
    trips.change((state) => recordPurchase(state, id, paid, now));
    list.change((state) => learnPurchase(state, paid.lines, at, history?.get().purchases ?? [], () => Crypto.randomUUID(), now));
    void history?.refresh();
    // Back from the purchase leads to where the receipt was added from, and not to an empty form.
    onPast((all) => [...all.filter((one) => one.kind !== 'receipt' && !(one.kind === 'trip' && one.id === id)), { kind: 'trip', id }]);
  };

  return past.map((one, i) => {
    const isTop = i === past.length - 1;
    const back = () => onPast((all) => all.slice(0, i));
    return (
      // What is underneath stays as it was, for the way back.
      <Layer key={`${i}${one.kind}${one.kind === 'trip' ? one.id : ''}`} isTop={isTop} style={StyleSheet.absoluteFill}>
        {one.kind === 'all' && (
          <PastScreen trips={finished} onOpen={(id) => open({ kind: 'trip', id })} onReceipt={reader && (() => open({ kind: 'receipt', into: null }))} onBack={back} />
        )}
        {one.kind === 'trip' && (
          <PastTrip
            trip={find(one.id)} trips={finished} snapshot={snapshot} change={trips.change} reader={reader} onBack={back}
            onMatch={(name, choice) => list.change((state) => setMatch(state, name, choice, Date.now()))}
            onReceipt={reader && (() => open({ kind: 'receipt', into: one.id }))}
          />
        )}
        {one.kind === 'receipt' && reader && (
          <FromReceipt
            trips={finished} branches={branches} items={snapshot.items} purchases={history?.get().purchases ?? []} reader={reader}
            into={one.into === null ? null : find(one.into) ?? null} onSave={save} onOpen={(id) => open({ kind: 'trip', id })} onBack={back}
          />
        )}
      </Layer>
    );
  });
}

/** Something that may be covered. What is covered can't be tapped or read aloud. */
export function Layer({ isTop, style, children }: { isTop: boolean; style: ViewStyle; children: ReactNode }) {
  return (
    <View style={[style, !isTop && styles.under]} aria-hidden={!isTop} importantForAccessibility={isTop ? 'auto' : 'no-hide-descendants'}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ under: { pointerEvents: 'none' } });
