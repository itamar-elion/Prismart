// The coming shopping as separate baskets, each with a price of its own: one for every place, and the supermarket's also by
// category. Pure.
import { findMatch, keyFor } from '@prismart/match';
import type { Choice, Match, Options } from '@prismart/match';
import type { Agorot } from '@prismart/basket';
import { CATEGORIES } from '../list/categories.ts';
import { groups, placeOf } from '../list/groups.ts';
import type { Item, Snapshot } from '../list/list.ts';
import type { Settings, Trip } from '../settings/settings.ts';
import { linesHere } from '../trips/estimate.ts';
import { answerFor } from './answer.ts';
import type { Prices, Shop, Wanted } from './prices.ts';
import { shopName } from './text.ts';

export type SubBasket = {
  key: string;
  /** null: the supermarket's. Otherwise the regular shop, whose own prices nobody publishes. */
  place: string | null;
  /** A part of the supermarket's basket. */
  category?: string;
  /** The stop of an accepted split: it is priced at this branch and no other. */
  branch?: string;
  items: Item[];
};

export const placeKey = (place: string | null, second = false) => `place:${place ?? ''}${second ? '|second' : ''}`;

/** What is still to buy, by where it is bought. Each item is in exactly one. */
export function placeBaskets(snapshot: Snapshot, trip: Trip | null = null): SubBasket[] {
  return groups(snapshot, trip).map(({ place, items, branch, second }) =>
    ({ key: placeKey(place, second), place, items, ...(branch !== undefined && { branch }) }));
}

/** The supermarket's basket by category. Empty when there is only one, which would be the same basket again. */
export function categoryBaskets(snapshot: Snapshot): SubBasket[] {
  const items = placeBaskets(snapshot).find(({ place }) => place === null)?.items ?? [];
  const parts = CATEGORIES.flatMap(({ key }): SubBasket[] => {
    const own = items.filter((item) => item.category === key);
    return own.length ? [{ key: `category:${key}`, place: null, category: key, items: own }] : [];
  });
  return parts.length > 1 ? parts : [];
}

/** Items of a regular shop without a product. Nobody is asked about them, so to price them one has to be guessed. */
export function toGuess({ items, places, matches }: Snapshot): Item[] {
  return items.filter((item) => item.bought === null && placeOf(places, item.category) !== null && !findMatch(matches, item.name)?.choice);
}

/** The likeliest product: of any maker when that is on offer. */
export const guessFrom = ({ anyBrand, options }: Options): Choice | null => (anyBrand ?? options[0])?.choice ?? null;

/** The products of a basket. Guesses count only for a regular shop; in the supermarket nothing is guessed. */
export function matchesOf({ place, items }: Pick<SubBasket, 'place' | 'items'>, matches: Match[], guesses: ReadonlyMap<string, Choice>): Match[] {
  if (place === null) return matches;
  const guessed = items.flatMap((item): Match[] => {
    const choice = guesses.get(item.id);
    return choice && !findMatch(matches, item.name)?.choice ? [{ name: keyFor(item.name, choice.byWeight), choice, at: 0 }] : [];
  });
  return guessed.length ? [...matches.filter(({ choice }) => choice), ...guessed] : matches;
}

export const basketLines = (basket: SubBasket, matches: Match[], guesses: ReadonlyMap<string, Choice>) =>
  linesHere(basket.items, matchesOf(basket, matches, guesses));

export type BasketPrice = {
  /** null: nothing in it has a price. */
  total: Agorot | null;
  shop: Shop | null;
  /** Items the total leaves out. */
  uncounted: number;
};

/** What a basket costs at the cheapest branch, or at the branch of its stop. */
export function priceOf(basket: SubBasket, matches: Match[], guesses: ReadonlyMap<string, Choice>, prices: Prices, settings: Settings): BasketPrice {
  const { branch, items } = basket;
  const offered = branch === undefined ? prices : { ...prices, branches: prices.branches.filter((shop) => shopName(shop) === branch) };
  // Looking for a second stop is slow, and is not asked here.
  const { best } = answerFor(basketLines(basket, matches, guesses), offered, { ...settings, secondStop: false });
  if (!best) return { total: null, shop: null, uncounted: items.length };
  return { total: best.basket.finalTotal, shop: best.shop, uncounted: items.length - best.basket.lines.length };
}

/** All of them together. `total` is null when none has a price. */
export function sumOf(all: BasketPrice[]): Omit<BasketPrice, 'shop'> {
  const known = all.flatMap(({ total }) => (total === null ? [] : [total]));
  return { total: known.length ? known.reduce((sum, one) => sum + one, 0) : null, uncounted: all.reduce((sum, one) => sum + one.uncounted, 0) };
}

/** Whether prices that were fetched for one question also answer another. */
export function covers(asked: Wanted, wanted: Wanted): boolean {
  const has = (all: string[] | undefined, some: string[]) => { const known = new Set(all); return some.every((one) => known.has(one)); };
  return has(asked.barcodes, wanted.barcodes) && Object.entries(wanted.codes).every(([chain, codes]) => has(asked.codes[chain], codes));
}
