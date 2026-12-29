// Ways to spend less, from what was bought. What was paid is compared only between receipts: a difference between two
// estimates, or between an estimate and a receipt, may be a mistake of the estimate.
import { priceBasket } from '@prismart/basket';
import type { Agorot, Line } from '@prismart/basket';
import { isBarcode } from '@prismart/prices/barcode';
import { category } from '../list/categories.ts';
import { DAY } from '../runout/suggest.ts';
import { forBasket, isAway } from '../settings/settings.ts';
import type { Settings } from '../settings/settings.ts';
import { toOffers } from '../shop/prices.ts';
import type { Prices } from '../shop/prices.ts';
import { about, exact, inShop, products, shopName } from '../shop/text.ts';
import type { From, Trip, TripLine } from '../trips/trips.ts';
import { byCategory, month, monthOf, usualByCategory } from './budget.ts';

export type Advice = { key: string; title: string; text: string; saving: string | null; from: From };

/** How many of the product: five carrots on the list may be one bag. */
const countOf = ({ quantity, expected }: TripLine) => (expected && !expected.byWeight ? expected.amount : quantity);

const RECENT = 90 * DAY;
/** A smaller difference isn't worth a line on the screen. */
const LEAST: Agorot = 100;
const MOST = 4;

/** Any other code belongs to one chain, where another chain may use the same number for something else. */
const shared = (code: string | null): code is string => code !== null && isBarcode(code);

type Paid = { name: string; quantity: number; unit: Agorot; shop: string; at: number };

const placeKey = ({ shop }: Trip) => shop.id ?? shop.name;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** What receipts say was paid for each product lately, the oldest first. */
function paid(trips: Trip[], now: number): Map<string, (Paid & { place: string })[]> {
  const all = new Map<string, (Paid & { place: string })[]>();
  for (const trip of [...trips].sort((a, b) => a.finishedAt - b.finishedAt)) {
    if (trip.finishedAt < now - RECENT || trip.finishedAt > now) continue;
    for (const line of trip.lines) {
      const { code, name, price, priceFrom } = line;
      const quantity = countOf(line);
      if (!shared(code) || price === null || priceFrom !== 'receipt' || !(quantity > 0)) continue;
      const one = { name, quantity, unit: price / quantity, shop: trip.shop.name, place: placeKey(trip), at: trip.finishedAt };
      all.set(code, [...(all.get(code) ?? []), one]);
    }
  }
  return all;
}

/** With the date, because an old price may not hold any more. */
function paidAt({ shop, at, unit }: Paid): string {
  const date = new Date(at);
  return `${inShop(shop)} ב־${date.getDate()}.${date.getMonth() + 1}: ${exact(unit)} ליחידה`;
}

type Ranked = Advice & { worth: Agorot };

function fromReceipts(trips: Trip[], now: number): Ranked[] {
  return [...paid(trips, now)].flatMap(([code, bought]): Ranked[] => {
    const last = bought.at(-1)!;
    // The latest price at each other place. Whatever it was before that no longer matters.
    const elsewhere = [...new Map(bought.filter(({ place }) => place !== last.place).map((one) => [one.place, one])).values()]
      .sort((a, b) => a.unit - b.unit)[0];
    const less = elsewhere ? Math.round((last.unit - elsewhere.unit) * last.quantity) : 0;
    if (elsewhere && less >= LEAST) {
      return [{
        key: `cheaper:${code}`, title: `${last.name}: שילמתם פחות ${inShop(elsewhere.shop)}`, from: 'receipt', worth: less,
        text: `${paidAt(last)}. ${paidAt(elsewhere)}${bought.filter(({ place }) => place === elsewhere.place).length > 1 ? '' : ', פעם אחת, ואולי במבצע'}.`,
        // What was paid once is no promise about the next time.
        saving: `הפרש של ${exact(less)}`,
      }];
    }
    // Against several earlier prices, so that one bought on sale doesn't make the usual price look like a rise.
    const earlier = bought.filter((one) => one !== last && one.place === last.place).map(({ unit }) => unit);
    if (earlier.length < 2) return [];
    const usual = median(earlier);
    const more = Math.round((last.unit - usual) * last.quantity);
    if (last.unit < 1.1 * usual || more < LEAST) return [];
    return [{
      key: `rise:${code}`, title: `${last.name}: המחיר עלה`, from: 'receipt', worth: more, saving: null,
      text: `${inShop(last.shop)} שילמתם ${exact(last.unit)} ליחידה, במקום ${exact(usual)} בדרך כלל. אולי שווה לבדוק מותג אחר.`,
    }];
  });
}

/** A category that already passed what it costs in a whole ordinary month. */
function fromCategories(trips: Trip[], now: number): Ranked[] {
  const key = monthOf(now);
  const usual = usualByCategory(trips, key);
  const current = month(trips, key);
  return byCategory(current).flatMap(({ category: name, amount }): Ranked[] => {
    const before = name === null ? undefined : usual.get(name);
    if (!before || amount < 1.2 * before || amount - before < 3000) return [];
    return [{
      key: `category:${name}`, title: `${category(name!).name}: יותר מהרגיל`, saving: null, worth: 0,
      from: current.estimate > 0 ? 'estimate' : 'receipt',
      text: `${about(amount)} החודש, לעומת ${about(before)} בחודש רגיל.`,
    }];
  }).slice(0, 1);
}

/** What the household buys again and again, and where it usually does. null: too little to compare. */
export function regularBasket(trips: Trip[], now: number): { shop: string; lines: Line[] } | null {
  const recent = trips.filter(({ finishedAt, shop }) => shop.id !== null && finishedAt > now - RECENT && finishedAt <= now)
    .sort((a, b) => a.finishedAt - b.finishedAt);
  const visits = new Map<string, number>();
  const bought = new Map<string, { trips: Set<string>; quantity: number }>();
  for (const { id, shop, lines } of recent) {
    visits.set(shop.id!, (visits.get(shop.id!) ?? 0) + 1);
    for (const line of lines) {
      const { code } = line;
      const quantity = countOf(line);
      if (shared(code) && quantity > 0) bought.set(code, { trips: (bought.get(code)?.trips ?? new Set()).add(id), quantity });
    }
  }
  const lines = [...bought].filter(([, one]) => one.trips.size >= 2).map(([code, { quantity }]) => ({ id: code, quantity, barcodes: [code] }));
  const [shop] = [...visits].sort((a, b) => b[1] - a[1])[0] ?? [];
  return shop && lines.length >= FEWEST ? { shop, lines } : null;
}
/** Fewer products say little about a shop. */
const FEWEST = 3;

/** Where the regular basket costs less today. Compares only products that both branches sell. */
export function cheaperShop({ shop, lines }: { shop: string; lines: Line[] }, prices: Prices, settings: Settings): Advice | null {
  const { household } = forBasket(settings);
  const offers = toOffers(prices, (one) => one.id === shop || (!one.fromReceipts && !isAway(settings.away, one)));
  const home = offers.find(({ id }) => id === shop);
  if (!home) return null;
  const sold = new Set(priceBasket(home, lines, household, prices.now).lines.map(({ lineId }) => lineId));
  const here = lines.filter(({ id }) => sold.has(id));
  let best: { id: string; count: number; usual: Agorot; there: Agorot } | null = null;
  for (const offer of offers) {
    if (offer === home) continue;
    const there = priceBasket(offer, here, household, prices.now);
    const count = there.lines.length;
    if (count < FEWEST || count < here.length / 2) continue;
    const shared = new Set(there.lines.map(({ lineId }) => lineId));
    const usual = priceBasket(home, here.filter(({ id }) => shared.has(id)), household, prices.now).finalTotal;
    if (!best || usual - there.finalTotal > best.usual - best.there) best = { id: offer.id, count, usual, there: there.finalTotal };
  }
  if (!best || best.usual - best.there < settings.leastSaving * 100) return null;
  const name = (id: string) => shopName(prices.branches.find((one) => one.id === id)!);
  return {
    key: `shop:${best.id}`, title: `הקניות הקבועות זולות יותר ${inShop(name(best.id))}`, from: 'estimate',
    text: `${products(best.count)} שאתם קונים שוב ושוב עולים שם בערך ${about(best.there)}, לעומת ${about(best.usual)} ${inShop(name(shop))}.`,
    saving: `חיסכון של בערך ${about(best.usual - best.there)} לפי מחירי היום`,
  };
}

/** What to say now, the most worthwhile first. */
export function advice(trips: Trip[], now: number, shop: Advice | null = null): Advice[] {
  const ranked = [...fromReceipts(trips, now), ...fromCategories(trips, now)].sort((a, b) => b.worth - a.worth);
  // The category closes the list, and must not be pushed out by yet another product.
  const [products, categories] = [ranked.filter(({ worth }) => worth > 0), ranked.filter(({ worth }) => worth === 0)];
  const room = MOST - categories.length - (shop ? 1 : 0);
  return [...(shop ? [shop] : []), ...[...products.slice(0, room), ...categories].map(({ worth, ...rest }) => rest)];
}
