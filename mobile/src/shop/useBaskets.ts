import type { Choice } from '@prismart/match';
import { useEffect, useState } from 'react';
import type { Snapshot } from '../list/list.ts';
import type { Products } from '../match/products.ts';
import type { Settings } from '../settings/settings.ts';
import { basketLines, covers, guessFrom, priceOf, toGuess } from './baskets.ts';
import type { BasketPrice, SubBasket } from './baskets.ts';
import { wantedFor } from './prices.ts';
import type { Wanted } from './prices.ts';
import { usePrices } from './useAnswer.ts';
import type { Ask } from './useAnswer.ts';

/** Several things are often added one after another, and one question is enough for them. */
const PAUSE_MS = 700;
/** The calculation holds the phone for a moment, so what was tapped has to be drawn first. */
const DRAW_MS = 50;
const NOTHING: ReadonlyMap<string, Choice> = new Map();

/** The likeliest product of each item that is bought at a regular shop, by the item's id. */
export function useGuesses(products: Products | null, snapshot: Snapshot): ReadonlyMap<string, Choice> {
  const [guesses, setGuesses] = useState(NOTHING);
  const items = toGuess(snapshot);
  const key = items.map(({ id, category, name }) => `${id} ${category} ${name}`).join('|');
  useEffect(() => {
    if (!products) return;
    let current = true;
    const timer = setTimeout(() => {
      // Without reception an item simply has no price until the next change.
      void Promise.all(items.map(async (item) => [item.id, await products.optionsFor(item).then(guessFrom, () => null)] as const))
        .then((all) => { if (current) setGuesses(new Map(all.flatMap(([id, choice]) => (choice ? [[id, choice] as const] : [])))); });
    }, items.length ? PAUSE_MS : 0);
    return () => { current = false; clearTimeout(timer); };
    // `key` stands for the items, which are new objects every time.
  }, [products, key]);
  return guesses;
}

/**
 * What each basket costs, by its key. null until there are prices. They are fetched only for products that were not asked
 * about yet, so ticking and changing a quantity need no reception.
 */
export function useBaskets(
  ask: Ask | null, baskets: SubBasket[], matches: Snapshot['matches'], guesses: ReadonlyMap<string, Choice>, settings: Settings | null,
): ReadonlyMap<string, BasketPrice> | null {
  const [asked, setAsked] = useState<string | null>(null);
  const [found, setFound] = useState<ReadonlyMap<string, BasketPrice> | null>(null);
  const lines = baskets.map((basket) => basketLines(basket, matches, guesses).lines);
  const wanted = JSON.stringify(wantedFor(lines.flat()));
  const { prices } = usePrices(asked === null ? null : ask, asked ?? '');

  const isEmpty = lines.every((own) => own.length === 0);
  useEffect(() => {
    if (isEmpty || (asked !== null && covers(JSON.parse(asked) as Wanted, JSON.parse(wanted) as Wanted))) return;
    const timer = setTimeout(() => setAsked(wanted), asked === null ? 0 : PAUSE_MS);
    return () => clearTimeout(timer);
  }, [asked, wanted, isEmpty]);

  const input = settings && JSON.stringify([
    lines, baskets.map(({ key, branch, items }) => [key, branch, items.length]), settings.benefits, settings.clubs, settings.away,
  ]);
  useEffect(() => {
    if (!prices || !settings) return;
    const timer = setTimeout(() => {
      setFound(new Map(baskets.map((basket) => [basket.key, priceOf(basket, matches, guesses, prices.prices, settings)])));
    }, DRAW_MS);
    return () => clearTimeout(timer);
    // `input` stands for the baskets and the settings, which are new objects every time.
  }, [prices, input]);

  return found;
}
