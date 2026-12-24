import { CATEGORIES, category } from './categories.ts';
import type { Item, PlaceRule, Snapshot } from './list.ts';

export type Group = { place: string | null; items: Item[] };

const ORDER = new Map<string, number>(CATEGORIES.map(({ key }, index) => [key, index]));

export function placeOf(places: PlaceRule[], key: string): string | null {
  return places.find((rule) => rule.category === key)?.place ?? null;
}

/** What is still to buy, by place: the supermarket first, then the shops by name. Inside, as the categories go. */
export function groups({ items, places }: Snapshot): Group[] {
  const byPlace = new Map<string | null, Item[]>();
  for (const item of items) {
    if (item.bought !== null) continue;
    const place = placeOf(places, item.category);
    byPlace.set(place, [...(byPlace.get(place) ?? []), item]);
  }
  const rank = (item: Item) => ORDER.get(item.category) ?? CATEGORIES.length;
  return [...byPlace]
    .map(([place, list]) => ({ place, items: list.sort((a, b) => rank(a) - rank(b) || a.created - b.created) }))
    .sort((a, b) => (a.place === null ? -1 : b.place === null ? 1 : a.place.localeCompare(b.place, 'he')));
}

/** What was bought and not cleared yet, the latest first. */
export function boughtItems({ items }: Snapshot): Item[] {
  return items.filter((item) => item.bought !== null).sort((a, b) => b.bought! - a.bought!);
}

/** The category to ask "supermarket or a regular shop?" about: on the list, worth asking, and never answered. */
export function unanswered({ items, places }: Snapshot): string | null {
  const answered = new Set(places.map((rule) => rule.category));
  const open = items.filter((item) => item.bought === null).sort((a, b) => a.created - b.created);
  return open.find((item) => category(item.category).ask && !answered.has(item.category))?.category ?? null;
}

/** The shops already named, to offer them instead of typing. */
export function shops(places: PlaceRule[]): string[] {
  return [...new Set(places.flatMap(({ place }) => (place ? [place] : [])))].sort((a, b) => a.localeCompare(b, 'he'));
}
