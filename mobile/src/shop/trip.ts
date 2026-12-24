// An accepted split. It is one of the household's settings and says only which items are bought at the second stop, so it
// never touches the rules of where a category is bought. It is over by itself when none of those items is left to buy.
import { placeOf } from '../list/groups.ts';
import type { Snapshot } from '../list/list.ts';
import type { Trip } from '../settings/settings.ts';

/** The split while it matters: some item of the second stop is still to buy, and still a supermarket item. */
export function currentTrip(trip: Trip | null, { items, places }: Pick<Snapshot, 'items' | 'places'>): Trip | null {
  if (!trip) return null;
  const moved = new Set(trip.moved);
  return items.some((item) => moved.has(item.id) && item.bought === null && placeOf(places, item.category) === null) ? trip : null;
}
