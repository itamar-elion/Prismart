import { useMemo, useSyncExternalStore } from 'react';
import { view } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import { settingsOf } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import type { Ask } from '../shop/useAnswer.ts';
import { finishedTrips, needsPrices } from './trips.ts';
import { useEstimate } from './usePricing.ts';
import type { TripsStore } from './useTrips.ts';

/** Of the latest trips. One whose products have no price anywhere waits for nothing, and must not hold up the others. */
const MOST = 3;

type Props = { list: ListStore; trips: TripsStore; settings: SettingsStore; ask: Ask };

/** Prices the trips that ended before their prices arrived. Shows nothing. */
export function PriceTrips({ trips, ...rest }: Props) {
  const { state, ready, status } = useSyncExternalStore(trips.subscribe, trips.get, trips.get);
  const waiting = useMemo(() => finishedTrips(state).filter((trip) => needsPrices(trip, Date.now())).slice(0, MOST), [state]);
  // Another status means that the reception came back, so it asks again.
  return ready && waiting.map(({ id }) => <PriceTrip key={`${id}${status}`} id={id} trips={trips} {...rest} />);
}

function PriceTrip({ id, list, trips, settings, ask }: Props & { id: string }) {
  const { state } = useSyncExternalStore(trips.subscribe, trips.get, trips.get);
  const trip = useMemo(() => finishedTrips(state).find((one) => one.id === id)!, [state, id]);
  const { matches } = view(useSyncExternalStore(list.subscribe, list.get, list.get).state);
  const own = settingsOf(useSyncExternalStore(settings.subscribe, settings.get, settings.get).state);
  useEstimate(ask, trip, matches, own, trips.change);
  return null;
}
