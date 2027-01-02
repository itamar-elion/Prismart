// What a receipt says about a trip: what was really paid, where it is not what was expected, and what that teaches about
// the prices in the chains' files.
import { toAgorot } from '@prismart/basket';
import type { Agorot } from '@prismart/basket';
import { amountOf, findMatch } from '@prismart/match';
import type { Match } from '@prismart/match';
import { isBarcode } from '@prismart/prices/barcode';
import { guessCategory } from '../list/categories.ts';
import type { Prices } from '../shop/prices.ts';
import { extraId, isExtra, putLine, removeLine, setPaidTotal, tripById } from './trips.ts';
import type { AnyTrip, Expected, Gap, Trip, TripLine, TripsState } from './trips.ts';

/** One line as it was read. `item` counts the lines that were sent, from 1. Amounts are in shekels. */
export type ReadLine = { name: string; barcode: string | null; quantity: number; weighed: boolean; paid: number; item: number | null };
export type Reading = {
  readable: boolean; complete: boolean; lines: ReadLine[]; discount: number; total: number | null;
  /** The shop and the day (YYYY-MM-DD) as printed. An earlier version of the function doesn't return them. */
  shop?: string | null; date?: string | null;
};

/** A smaller difference is not worth a word. */
const IGNORED: Agorot = 100;
/** After this a price that was paid says little about today. */
const LEARN_MS = 30 * 24 * 60 * 60 * 1000;

/** The lines a receipt is compared with. What only an earlier reading added is read again. */
export const linesToRead = (trip: AnyTrip): TripLine[] => trip.lines.filter(({ id }) => !isExtra(trip, id));

/** Whether the lines add up to the total. If not, a line was probably missed or misread. */
export function addsUp({ complete, lines, discount, total }: Reading): boolean {
  const sum = lines.reduce((all, { paid }) => all + toAgorot(paid), 0) - toAgorot(discount);
  return complete && total !== null && Math.abs(sum - toAgorot(total)) <= IGNORED;
}

/** Writes what was read into the trip. Reading the same receipt again gives the same trip. */
export function applyReading(state: TripsState, id: string, reading: Reading, matches: Match[], now: number): TripsState {
  const trip = tripById(state, id);
  if (!trip || !reading.readable) return state;
  const sent = linesToRead(trip);
  const found = new Map<number, ReadLine[]>();
  const extras: ReadLine[] = [];
  for (const line of reading.lines) {
    if (line.item !== null && sent[line.item - 1]) found.set(line.item, [...(found.get(line.item) ?? []), line]);
    else extras.push(line);
  }

  let next = state;
  for (const [item, read] of found) {
    const before = sent[item - 1]!;
    const line = paidLine(before, read, matches);
    // The same receipt again doesn't ask again what was already answered.
    const answered = line.gap !== null && before.gap !== null && before.priceFrom === 'receipt' && before.price === line.price;
    next = putLine(next, id, answered ? before : line, now);
  }
  extras.forEach(({ name, barcode, quantity, paid }, i) => {
    next = putLine(next, id, {
      id: extraId(id, i), name: name.trim().slice(0, 200) || 'מוצר מהקבלה', quantity: usable(quantity), category: guessCategory(name),
      // After the end, so that the order of the shop is not learned from it.
      tickedAt: (trip.finishedAt ?? now) + 1,
      code: barcodeOf(barcode), price: toAgorot(paid), priceFrom: 'receipt', expected: null,
      printed: name.trim().slice(0, 200) || null, gap: null,
    }, now);
  });
  for (const { id: old } of trip.lines) {
    if (isExtra(trip, old) && Number(old.slice(24)) >= extras.length) next = removeLine(next, id, old, now);
  }
  return reading.total !== null && reading.total > 0 ? setPaidTotal(next, id, toAgorot(reading.total), now) : next;
}

export const usable = (quantity: number) => (quantity > 0 ? Math.min(9999, Math.max(0.01, Math.round(quantity * 1000) / 1000)) : 1);

function paidLine(line: TripLine, read: ReadLine[], matches: Match[]): TripLine {
  const price = read.reduce((sum, { paid }) => sum + toAgorot(paid), 0);
  const [first] = read as [ReadLine];
  const barcode = read.every((one) => one.barcode === first.barcode) ? barcodeOf(first.barcode) : null;
  const paid: TripLine = { ...line, price, priceFrom: 'receipt', printed: first.name.trim().slice(0, 200) || null, gap: null };
  // The list may say two where the receipt says one. That is not a gap in the price.
  const amount = read.reduce((sum, { quantity }) => sum + quantity, 0);
  if (!line.expected) {
    const counted = amount > 0 && !read.some(({ weighed }) => weighed);
    return { ...paid, code: line.code ?? barcode, quantity: counted ? usable(amount) : line.quantity };
  }
  const same = read.every(({ weighed }) => weighed === line.expected!.byWeight) && amount > 0;
  const expected = same ? scaled(line.expected, line.expected.byWeight ? Math.round(amount * 1000) : amount) : line.expected;
  // What was counted at home stays counted: `expected` has the weight.
  const isCounted = line.expected.byWeight && amountOf(line).unit !== 'count';
  const checked = { ...paid, expected, quantity: same && !isCounted ? usable(amount) : line.quantity };
  const isOther = barcode !== null && line.code !== null && barcode !== line.code;
  if (Math.abs(price - expected.price) <= IGNORED) return isOther ? { ...checked, code: barcode } : checked;
  if (!isOther) return { ...checked, gap: reason(price, expected, barcode !== null) };
  // With "any brand" another product is what was asked for.
  const choice = findMatch(matches, line.name)?.choice;
  return { ...checked, code: barcode, gap: choice && !choice.anyBrand ? 'other' : 'product' };
}

function scaled(expected: Expected, amount: number): Expected {
  if (!(amount >= 1) || amount === expected.amount) return expected;
  const part = (price: Agorot) => Math.round((price * amount) / expected.amount);
  return { ...expected, amount, regular: part(expected.regular), price: part(expected.price) };
}

function reason(price: Agorot, { promo, regular }: Expected, sameProduct: boolean): Gap {
  if (promo && Math.abs(price - regular) <= IGNORED) return 'promo';
  return sameProduct && !promo ? 'price' : 'ask';
}

/** As the chains' files write it, or null for a number that can't be a barcode, such as one that was misread. */
export function barcodeOf(printed: string | null): string | null {
  const code = (printed ?? '').trim().replace(/^0+/, '');
  return isBarcode(code) ? code : null;
}

/** What a person answered, or what they say was really paid. */
export function answerGap(state: TripsState, id: string, line: TripLine, answer: Gap | { paid: Agorot }, now: number): TripsState {
  if (typeof answer === 'string') return putLine(state, id, { ...line, gap: answer }, now);
  const near = line.expected !== null && Math.abs(answer.paid - line.expected.price) <= IGNORED;
  return putLine(state, id, { ...line, price: answer.paid, gap: near ? null : 'ask' }, now);
}

/**
 * The prices, with what the receipts taught. What was paid counts at that branch as long as the file still says what it
 * said then, and a promotion that was not given is not counted there again. Later trips were already expected to cost the
 * corrected price, so they are followed from the oldest.
 */
export function correct(prices: Prices, trips: Trip[], now: number): Prices {
  /** In agorot for one unit or a kilogram, by branch and product. */
  const units = new Map<string, Agorot>();
  const refused = new Set<string>();
  const branches = new Map(prices.branches.map((branch) => [branch.id, branch]));
  const places = new Map(prices.products.map(({ code }, i) => [code, i]));
  for (const { shop, finishedAt, lines } of [...trips].sort((a, b) => a.finishedAt - b.finishedAt)) {
    const branch = shop.id === null ? undefined : branches.get(shop.id);
    if (!branch || now - finishedAt > LEARN_MS) continue;
    for (const { code, price, priceFrom, expected, gap } of lines) {
      const at = code === null ? undefined : places.get(code);
      const listed = at === undefined ? null : branch.prices[at];
      if (listed == null || price === null || priceFrom !== 'receipt' || !expected) continue;
      if (expected.promo) {
        const promo = promoAt(branch.id, expected.promo.id, expected.promo.text);
        if (gap === 'promo') refused.add(promo);
        else if (gap === null) refused.delete(promo);
        continue;
      }
      const key = `${branch.id}|${at}`;
      const inFile = expected.unit === toAgorot(listed);
      if (gap === 'price' && price > 0 && (inFile || expected.unit === units.get(key))) {
        units.set(key, Math.round(price / (expected.byWeight ? expected.amount / 1000 : expected.amount)));
      } else if (gap === null && inFile) {
        units.delete(key);
      }
    }
  }
  if (!units.size && !refused.size) return prices;
  const given = <P extends { id: string; description: string; branches: string[] }>(promos: P[]): P[] =>
    promos.map((promo) => ({ ...promo, branches: promo.branches.filter((id) => !refused.has(promoAt(id, promo.id, promo.description))) }));
  return {
    ...prices,
    branches: prices.branches.map((branch) => ({
      ...branch,
      prices: branch.prices.map((price, i) => { const unit = units.get(`${branch.id}|${i}`); return unit === undefined ? price : unit / 100; }),
    })),
    promos: given(prices.promos),
    ...(prices.clubPromos && { clubPromos: given(prices.clubPromos) }),
  };
}

const promoAt = (branch: string, id: string, text: string) => JSON.stringify([branch, id, text]);
