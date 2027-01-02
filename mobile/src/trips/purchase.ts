// A purchase that is written down from its receipt: nobody ticked a list for it. What was read is a draft that a person
// checks first. It becomes a finished trip, and its products join what the household is known to buy.
import type { Agorot } from '@prismart/basket';
import { toAgorot } from '@prismart/basket';
import { amountOf, withAmount } from '@prismart/match';
import { guessCategory } from '../list/categories.ts';
import { buy, removeItems, view } from '../list/list.ts';
import type { Change as ListChange, Item, ListState } from '../list/list.ts';
import { sameItem } from '../runout/suggest.ts';
import type { Purchase } from '../runout/suggest.ts';
import { addPaidTrip, extraId, isRecorded, putLine, setPaidTotal, tripById } from './trips.ts';
import type { Trip, TripShop, TripsState } from './trips.ts';
import { barcodeOf, usable } from './receipt.ts';
import type { Reading } from './receipt.ts';

const DAY = 24 * 60 * 60 * 1000;
/** Names that are sent with the photos. The function takes up to 200. */
const MOST_KNOWN = 150;
/** Two readings of one total. */
const SAME_TOTAL: Agorot = 100;

/** A name the household uses, so that "חלב תנ 3% קרט" on a receipt becomes its "חלב". */
export type Known = { name: string; quantity: number; category: string };

export type DraftLine = {
  key: number;
  name: string;
  /** As it came out of the receipt. */
  printed: string;
  quantity: number;
  weighed: boolean;
  category: string;
  code: string | null;
  price: Agorot;
};

/** What is on the list now, and then what was bought lately. Each once. */
export function knownNames(items: Item[], purchases: Purchase[]): Known[] {
  const found = new Map<string, Known>();
  const waiting = [...items].sort((a, b) => Number(a.bought !== null) - Number(b.bought !== null));
  for (const { name, quantity, category } of [...waiting, ...[...purchases].sort((a, b) => b.at - a.at)]) {
    const title = amountOf({ name, quantity }).title;
    const key = sameItem(title);
    if (key && !found.has(key)) found.set(key, { name: title, quantity: 1, category });
    if (found.size >= MOST_KNOWN) break;
  }
  return [...found.values()];
}

/** The products of a receipt, by the names the household knows them by. */
export function draftOf({ lines }: Reading, known: Known[]): DraftLine[] {
  const times = new Map<number, number>();
  for (const { item } of lines) if (item !== null) times.set(item, (times.get(item) ?? 0) + 1);
  return lines.map(({ name, barcode, quantity, weighed, paid, item }, key) => {
    const printed = name.trim().replace(/\s+/g, ' ').slice(0, 200) || 'מוצר מהקבלה';
    const match = item === null ? undefined : known[item - 1];
    return {
      // Two yogurts of one name on the list stay two products.
      key, printed, name: match && times.get(item!) === 1 ? match.name : printed,
      quantity: usable(quantity), weighed, category: match?.category ?? guessCategory(printed, known), code: barcodeOf(barcode), price: toAgorot(paid),
    };
  });
}

/** The name and the number that say what was bought. A weight is said in the name, as on the list. */
export const bought = ({ name, quantity, weighed }: DraftLine) =>
  (weighed ? withAmount(amountOf({ name, quantity: 1 }).title, { unit: 'kilo', value: Math.max(1, Math.round(quantity * 1000)) }) : { name, quantity });

/**
 * The same for the habits, which go by the name: without the weight in it, or each steak would be another product. Kilograms
 * of something that is otherwise counted are told from pieces by their fraction (`amountOf`), and only whole ones need words.
 */
function habit(line: DraftLine): { name: string; quantity: number } {
  if (!line.weighed) return bought(line);
  const { title, unit } = amountOf({ name: line.name, quantity: 1 });
  if (unit === 'count') return { name: title, quantity: 1 };
  // The database keeps two digits of it.
  const kilos = Math.round(line.quantity * 100) / 100;
  return Number.isInteger(kilos) ? bought(line) : { name: title, quantity: kilos };
}

export type Paid = { shop: TripShop; at: number; total: Agorot; lines: DraftLine[] };

/** Adds the purchase, or gives its products to one that was added by hand with only an amount. */
export function recordPurchase(state: TripsState, id: string, { shop, at, total, lines }: Paid, now: number): TripsState {
  const known = tripById(state, id);
  let next = known ? setPaidTotal(state, id, total, now) : addPaidTrip(state, id, shop, at, total, now);
  const trip = tripById(next, id);
  if (!trip) return state;
  lines.forEach((line, i) => {
    next = putLine(next, id, {
      id: extraId(id, i), ...bought(line), category: line.category,
      // After the end, so that the order of the shop is not learned from it.
      tickedAt: (trip.finishedAt ?? at) + 1,
      code: line.code, price: line.price, priceFrom: 'receipt', expected: null, printed: line.printed, gap: null,
    }, now);
  });
  return next;
}

const NOT_PRODUCTS = /^(שקי(ת|ות)($|\s+(נשיאה|קני|גופי|ניילון))|פי?קדון)/;
const dayOf = (at: number) => new Date(at).toDateString();

/** The items on the list that this purchase brought home. What was added to the list after that day is still needed. */
export const broughtHome = (items: Item[], lines: DraftLine[], at: number): Item[] => {
  const names = new Set(lines.filter(({ price }) => price > 0).map(({ name }) => sameItem(name)));
  const end = new Date(at).setHours(23, 59, 59, 999);
  return items.filter((item) => item.bought === null && item.created <= end && names.has(sameItem(amountOf(item).title)));
};

/** Takes them off the list, and remembers the other products as bought that day, so that they are offered when they run out. */
export function learnPurchase(state: ListState, lines: DraftLine[], at: number, purchases: Purchase[], newId: () => string, now: number): ListState {
  const { items } = view(state);
  const home = broughtHome(items, lines, at);
  let next = state;
  for (const item of home) next = buy(next, item, at);
  const gone = new Set(home.map(({ id }) => id));
  next = removeItems(next, view(next).items.filter(({ id }) => gone.has(id)), now);
  // A tick of that day already says so.
  const said = new Set([
    ...home.map((item) => sameItem(amountOf(item).title)),
    ...[...purchases, ...items.flatMap((item) => (item.bought === null ? [] : [{ ...item, at: item.bought }]))]
      .filter((one) => dayOf(one.at) === dayOf(at)).map((one) => sameItem(amountOf(one).title)),
  ]);
  const queue: ListChange[] = [];
  for (const line of lines) {
    const key = sameItem(line.name);
    if (!key || said.has(key) || line.price <= 0 || NOT_PRODUCTS.test(line.name)) continue;
    said.add(key);
    queue.push({ kind: 'item', id: newId(), at, fields: { ...habit(line), category: line.category, bought: at, deleted: true } });
  }
  return queue.length ? { ...next, queue: [...next.queue, ...queue] } : next;
}

/** A purchase that is probably this one: the same day, and the same shop or the same amount. */
export const alreadyThere = (trips: Trip[], { shop, at, total }: Pick<Paid, 'shop' | 'at' | 'total'>): Trip | undefined =>
  trips.find((trip) => dayOf(trip.finishedAt) === dayOf(at)
    && (trip.shop.name === shop.name || (trip.total !== null && trip.totalFrom === 'receipt' && Math.abs(trip.total - total) <= SAME_TOTAL)));

/** Whether its receipt can still give it its products. */
export const lacksLines = (trip: Trip) => isRecorded(trip) && !trip.lines.length;

export const dayText = (at: number): string => {
  const date = new Date(at);
  return `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`;
};

/** Trips are kept for 400 days. */
const OLDEST_MS = 395 * DAY;

/**
 * A day as a person writes it, "23.12" or "23/12/26", or as the receipt's reader does, "2026-12-23". Without a year it is the
 * last such day. Today is now, and another day is its noon. null: not a day, or one that is not kept.
 */
export function readDay(text: string, now: number): number | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
  const typed = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}|\d{2}))?$/.exec(text.trim());
  if (!iso && !typed) return null;
  const [day, month] = (iso ? [iso[3], iso[2]] : [typed![1], typed![2]]).map(Number) as [number, number];
  const written = iso ? iso[1] : typed![3];
  const at = (year: number) => new Date(year, month - 1, day, 12);
  const today = new Date(now);
  let date = at(written ? Number(written) + (written.length === 2 ? 2000 : 0) : today.getFullYear());
  if (!written && date.getTime() > now && date.toDateString() !== today.toDateString()) date = at(today.getFullYear() - 1);
  if (date.getDate() !== day || date.getMonth() !== month - 1) return null;
  if (date.toDateString() === today.toDateString()) return now;
  return date.getTime() < now && date.getTime() > now - OLDEST_MS ? date.getTime() : null;
}
