// What the shopping screen shows: what is bought at the shop one stands in, in the order one walks through it.
import { CATEGORIES } from '../list/categories.ts';
import { groups, shops as namedShops } from '../list/groups.ts';
import type { Item, Snapshot } from '../list/list.ts';
import type { Trip as Split } from '../settings/settings.ts';
import { isExtra } from './trips.ts';
import type { AnyTrip, Trip, TripLine, TripShop } from './trips.ts';

/** What is still to buy: at this shop, and everywhere else. */
export function toBuy(snapshot: Snapshot, split: Split | null, shop: TripShop): { here: Item[]; elsewhere: Item[] } {
  const all = groups(snapshot, split);
  const own = shop.id === null && namedShops(snapshot.places).includes(shop.name);
  // At a branch that is neither stop of the split, everything from the supermarket is bought.
  const second = split?.second === shop.name;
  const isStop = split !== null && (second || split.main === shop.name);
  const isHere = (group: (typeof all)[number]) =>
    (own ? group.place === shop.name : group.place === null && (!isStop || Boolean(group.second) === second));
  return {
    here: all.filter(isHere).flatMap(({ items }) => items),
    elsewhere: all.filter((group) => !isHere(group)).flatMap(({ items }) => items),
  };
}

/** One row of the screen. `ticked` is the line it became in the trip. */
export type Row = { id: string; name: string; quantity: number; category: string; ticked: TripLine | null };
export type Aisle = { category: string; rows: Row[] };

/** The rows by category. What was ticked stays where it was, so that nothing moves under the finger. */
export function aisles(here: Item[], lines: TripLine[], order: string[], created: Map<string, number>): Aisle[] {
  const rows: Row[] = [
    ...here.map(({ id, name, quantity, category }) => ({ id, name, quantity, category, ticked: null })),
    ...lines.map((line) => ({ id: line.id, name: line.name, quantity: line.quantity, category: line.category, ticked: line })),
  ];
  const since = (row: Row) => created.get(row.id) ?? row.ticked?.tickedAt ?? 0;
  const byCategory = grouped(rows);
  const rank = (key: string) => { const at = order.indexOf(key); return at < 0 ? order.length : at; };
  return [...byCategory]
    .map(([category, own]) => ({ category, rows: own.sort((a, b) => since(a) - since(b) || (a.id < b.id ? -1 : 1)) }))
    .sort((a, b) => rank(a.category) - rank(b.category));
}

function grouped(rows: Row[]): Map<string, Row[]> {
  const all = new Map<string, Row[]>();
  for (const row of rows) all.set(row.category, [...(all.get(row.category) ?? []), row]);
  return all;
}

/** How many past trips teach the order of a shop. */
const LEARN_FROM = 5;
/** Fewer categories than this say little about the way through the shop. */
const LEAST = 3;

export const sameShop = (a: TripShop, b: TripShop) => (a.id !== null || b.id !== null ? a.id === b.id : a.name === b.name);

/**
 * The categories in the order this household walks through this shop, learned from the order things were ticked there.
 * No chain publishes its aisles. A category that was not bought there yet stays after the one it follows in the usual order.
 */
export function aisleOrder(trips: Trip[], shop: TripShop): string[] {
  const usual: string[] = CATEGORIES.map(({ key }) => key);
  const places = new Map<string, number[]>();
  const walks = trips.filter((trip) => sameShop(trip.shop, shop)).map(walk).filter((keys) => keys.length >= LEAST).slice(0, LEARN_FROM);
  for (const keys of walks) keys.forEach((key, i) => places.set(key, [...(places.get(key) ?? []), i / (keys.length - 1)]));
  const average = (key: string) => { const all = places.get(key)!; return all.reduce((sum, at) => sum + at, 0) / all.length; };
  const order = usual.filter((key) => places.has(key)).sort((a, b) => average(a) - average(b));
  usual.forEach((key, i) => {
    if (places.has(key) || !order.length) return;
    const before = usual.slice(0, i).findLast((other) => order.includes(other));
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, key);
  });
  return order.length ? order : usual;
}

/** The categories by the middle of their ticks, so that one thing remembered at the end doesn't move its whole category. */
function walk({ lines, finishedAt }: Trip): string[] {
  const at = new Map<string, number[]>();
  lines.filter(({ tickedAt }) => tickedAt <= finishedAt).forEach(({ category }, i) => at.set(category, [...(at.get(category) ?? []), i]));
  const middle = (key: string) => { const all = at.get(key)!; return all[Math.floor((all.length - 1) / 2)]!; };
  return [...at.keys()].sort((a, b) => middle(a) - middle(b));
}

/** What was ticked, as a line that has no price yet. */
export const toLine = ({ id, name, quantity, category }: Omit<Row, 'ticked'>, tickedAt: number): TripLine =>
  ({ id, name, quantity, category, tickedAt, code: null, price: null, priceFrom: 'estimate', expected: null, printed: null, gap: null });

/** The items of a trip as the list holds bought items, for putting them back when the trip goes on. */
export const asItems = (trip: AnyTrip): Item[] => trip.lines.filter(({ id }) => !isExtra(trip, id)).map(({ id, name, quantity, category, tickedAt }) =>
  ({ id, name, quantity, category, bought: tickedAt, created: tickedAt, clock: {} }));

/** The shops of the latest trips, each once. */
export function recentShops(trips: Trip[], most: number): TripShop[] {
  const found: TripShop[] = [];
  for (const { shop } of trips) if (!found.some((one) => sameShop(one, shop))) found.push(shop);
  return found.slice(0, most);
}
