import { findMatch, isSearchable, itemKey, optionsFor, readName, termsOf } from '@prismart/match';
import type { Found, Options } from '@prismart/match';
import { category } from '../list/categories.ts';
import { placeOf } from '../list/groups.ts';
import type { Item, Snapshot } from '../list/list.ts';

export type Named = Pick<Item, 'name' | 'category'>;
export type Products = ReturnType<typeof openProducts>;

/** The products to offer for a name. An answer is kept while the app is open; a failure is not. */
export function openProducts(search: (terms: string[][]) => Promise<Found[]>) {
  const asked = new Map<string, Promise<Options>>();
  return {
    optionsFor({ name, category }: Named): Promise<Options> {
      const key = `${category} ${itemKey(name)}`;
      const known = asked.get(key);
      if (known) return known;
      const answer = search(termsOf(readName(name).words)).then((found) => optionsFor(name, category, found));
      asked.set(key, answer);
      answer.catch(() => asked.delete(key));
      return answer;
    },
  };
}

/** What to ask "which product?" about, the newest first: bought in the supermarket, and nobody has answered yet. */
export function toMatch({ items, places, matches }: Snapshot): Item[] {
  const answered = new Set(places.map((rule) => rule.category));
  const seen = new Set<string>();
  return items.filter((item) => item.bought === null && isSearchable(item.name)
    && placeOf(places, item.category) === null
    // It may yet turn out to belong to a shop of its own.
    && (answered.has(item.category) || !category(item.category).ask)
    && !findMatch(matches, item.name))
    .sort((a, b) => b.created - a.created)
    .filter(({ name }) => !seen.has(itemKey(name)) && seen.add(itemKey(name)));
}
