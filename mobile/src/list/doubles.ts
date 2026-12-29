// The same product written by two phones, when one of them had no reception and could not see the other's.
import { amountOf, comparableAmount } from '@prismart/match';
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
export function larger(rows: Item[]): Pick<Item, 'name' | 'quantity'> {
  // What somebody wrote comes before a usual amount that nobody did.
  const said = rows.filter((row) => amountOf(row).said);
  const from = said.length ? said : rows;
  const { name, quantity } = from.reduce((most, row) => (comparableAmount(row) > comparableAmount(most) ? row : most));
  // A plain number needs no other name, and the first row may be spelled as someone likes it.
  return amountOf(rows[0]!).unit === 'count' ? { name: rows[0]!.name, quantity } : { name, quantity };
}

const isSame = (a: Pick<Item, 'name' | 'quantity'>, b: Pick<Item, 'name' | 'quantity'>) => a.name === b.name && a.quantity === b.quantity;

/** Keeps the first row. If two phones do it at once, both keep the same one. */
export function join(state: ListState, rows: Item[], now: number): ListState {
  const [kept, ...rest] = rows;
  const amount = larger(rows);
  const left = removeItems(state, rest, now);
  return isSame(kept!, amount) ? left : editItem(left, kept!, now, amount);
}

export function unjoin(state: ListState, rows: Item[], now: number): ListState {
  const [kept, ...rest] = rows;
  const back = restoreItems(state, rest, now);
  // Later than the change that `join` made, even if the clock has not moved since.
  return isSame(kept!, larger(rows)) ? back : editItem(back, kept!, now + 1, { name: kept!.name, quantity: kept!.quantity });
}
