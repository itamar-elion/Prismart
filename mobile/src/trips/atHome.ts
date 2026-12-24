import { view } from '../list/list.ts';
import type { Item } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import { settingsOf } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { currentTrip } from '../shop/trip.ts';
import { toBuy, toLine } from './shopping.ts';
import { openTrip, putLine, removeLine } from './trips.ts';
import type { TripsStore } from './useTrips.ts';

/** Says that something was ticked on the list (`at`), or that the tick was taken back (null). Called before the list changes. */
export type OnTick = (item: Item, at: number | null) => void;

/**
 * In the middle of a trip, a tick on the list at home is a tick in the shop too: whoever shops may do it there out of
 * habit. What is bought elsewhere stays out of the trip.
 */
export const ticksInTrip = (list: ListStore, trips: TripsStore, settings: SettingsStore): OnTick => (item, at) => {
  const trip = openTrip(trips.get().state);
  if (!trip) return;
  if (at === null) {
    if (trip.lines.some(({ id }) => id === item.id)) trips.change((now) => removeLine(now, trip.id, item.id, Date.now()));
    return;
  }
  const snapshot = view(list.get().state);
  const { here } = toBuy(snapshot, currentTrip(settingsOf(settings.get().state).trip, snapshot), trip.shop);
  if (here.some(({ id }) => id === item.id)) trips.change((now) => putLine(now, trip.id, toLine(item, at), at));
};
