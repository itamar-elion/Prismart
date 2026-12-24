import { CATEGORIES, guessCategory } from './categories.ts';
import { placeOf } from './groups.ts';
import type { PlaceRule } from './list.ts';

export const SUPERMARKET = 'סופר';

/** Every category and where it is bought, filtered by its name, by the shop, or by a product that belongs to it. */
export function sources(places: PlaceRule[], query = ''): { key: string; name: string; place: string | null }[] {
  const all = CATEGORIES.map(({ key, name }) => ({ key, name, place: placeOf(places, key) }));
  const text = query.trim();
  if (!text) return all;
  const found = all.filter(({ name, place }) => name.includes(text) || (place ?? SUPERMARKET).includes(text));
  return found.length ? found : all.filter(({ key }) => key !== 'other' && key === guessCategory(text));
}
