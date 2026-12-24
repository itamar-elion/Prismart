// The same product written by two phones, when one of them had no reception and could not see the other's.
import { sameItem } from '../runout/suggest.ts';
import { editItem, removeItems, restoreItems } from './list.ts';
import type { Item, ListState } from './list.ts';

/** The first product that is still to buy more than once, or null. The same row comes first on every phone. */
export function doubled(items: Item[]): Item[] | null {
  const byName = new Map<string, Item[]>();
  for (const item of items) {
    if (item.bought !== null) continue;
    const key = sameItem(item.name);
    byName.set(key, [...(byName.get(key) ?? []), item]);
  }
  const found = [...byName.values()].find((rows) => rows.length > 1);
  return found?.sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1)) ?? null;
}

/** What is left after joining: the larger amount, because both most likely meant the same need. */
export const joinedQuantity = (rows: Item[]): number => Math.max(...rows.map(({ quantity }) => quantity));

/** Keeps the first row. If two phones do it at once, both keep the same one. */
export function join(state: ListState, rows: Item[], now: number): ListState {
  const [kept, ...rest] = rows;
  const quantity = joinedQuantity(rows);
  const left = removeItems(state, rest, now);
  return kept!.quantity === quantity ? left : editItem(left, kept!, now, { quantity });
}

export function unjoin(state: ListState, rows: Item[], now: number): ListState {
  const [kept, ...rest] = rows;
  const back = restoreItems(state, rest, now);
  // Later than the change that `join` made, even if the clock has not moved since.
  return kept!.quantity === joinedQuantity(rows) ? back : editItem(back, kept!, now + 1, { quantity: kept!.quantity });
}
