// What finished trips add up to: months, categories and trends. Pure, and all amounts are in agorot. An amount is either
// what a receipt says or an estimate, and the two are never added up without saying so.
import type { Agorot } from '@prismart/basket';
import { MAX_BUDGET } from '../settings/settings.ts';
import type { Trip } from '../trips/trips.ts';

export type Month = {
  /** 'YYYY-MM', by the phone's clock. */
  key: string;
  /** The latest first. */
  trips: Trip[];
  total: Agorot;
  receipt: Agorot;
  estimate: Agorot;
  /** Trips with no amount at all. They are not in the total. */
  unpricedTrips: number;
  /** Items with no price, in trips whose total is an estimate: the real total is higher. */
  unpricedItems: number;
};

export const monthOf = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

export function addMonths(key: string, count: number): string {
  const [year, month] = key.split('-').map(Number) as [number, number];
  return monthOf(new Date(year, month - 1 + count, 1).getTime());
}

export function daysIn(key: string): number {
  const [year, month] = key.split('-').map(Number) as [number, number];
  return new Date(year, month, 0).getDate();
}

export function month(trips: Trip[], key: string, untilDay = 31): Month {
  const own = trips.filter(({ finishedAt }) => monthOf(finishedAt) === key && new Date(finishedAt).getDate() <= untilDay)
    .sort((a, b) => b.finishedAt - a.finishedAt);
  const sum = (from: Trip['totalFrom']) =>
    own.reduce((total, trip) => (trip.totalFrom === from ? total + (trip.total ?? 0) : total), 0);
  const [receipt, estimate] = [sum('receipt'), sum('estimate')];
  return {
    key, trips: own, receipt, estimate, total: receipt + estimate,
    unpricedTrips: own.filter(({ total }) => total === null).length,
    unpricedItems: own.filter(({ total, totalFrom }) => total !== null && totalFrom === 'estimate')
      .reduce((count, { lines }) => count + lines.filter(({ price }) => price === null).length, 0),
  };
}

/** The month the first trip was recorded in. It may have begun without the app, so nothing is compared with it. */
const firstMonth = (trips: Trip[]): string | null =>
  (trips.length ? monthOf(Math.min(...trips.map(({ finishedAt }) => finishedAt))) : null);

/** Up to `most` whole months before `key`, the latest first. */
function wholeMonths(trips: Trip[], key: string, most: number): Month[] {
  const first = firstMonth(trips);
  const found: Month[] = [];
  for (let at = addMonths(key, -1); first !== null && at > first && found.length < most; at = addMonths(at, -1)) found.push(month(trips, at));
  return found;
}

/** `count` months up to `key`, the oldest first, without the empty ones from before the first trip. */
export function trend(trips: Trip[], key: string, count = 6): Month[] {
  const first = firstMonth(trips) ?? key;
  return Array.from({ length: count }, (_, i) => addMonths(key, i + 1 - count)).filter((at) => at >= first || at === key)
    .map((at) => month(trips, at));
}

/** What an ordinary month costs. null before there is a whole month to learn from. */
export function usualTotal(trips: Trip[], key: string): Agorot | null {
  const months = wholeMonths(trips, key, 3).filter(({ total }) => total > 0);
  return months.length ? Math.round(months.reduce((sum, { total }) => sum + total, 0) / months.length) : null;
}

/**
 * What was spent by this day of the previous month. A few big trips make a month, so stretching the days so far over the
 * rest of it would frighten people after every big one.
 */
export function sameTimeBefore(trips: Trip[], now: number): Agorot | null {
  const [before] = wholeMonths(trips, monthOf(now), 1);
  if (!before?.total) return null;
  const today = new Date(now);
  // The last day of a short month stands beside the whole of a longer one.
  const day = today.getDate() === daysIn(monthOf(now)) ? 31 : today.getDate();
  return month(trips, before.key, day).total;
}

/** By category, the largest first. `null` is what a trip cost beyond its priced items. The parts add up to the total. */
export function byCategory({ trips }: Pick<Month, 'trips'>): { category: string | null; amount: Agorot }[] {
  const sums = new Map<string | null, number>();
  const add = (category: string | null, amount: number) => sums.set(category, (sums.get(category) ?? 0) + amount);
  for (const { total, lines } of trips) {
    if (total === null) continue;
    const priced = lines.reduce((sum, { price }) => sum + (price ?? 0), 0);
    // A discount on the whole purchase is shared between its items.
    const share = priced > total ? total / priced : 1;
    for (const { category, price } of lines) if (price !== null) add(category, price * share);
    if (priced < total) add(null, total - priced);
  }
  return [...sums].map(([category, amount]) => ({ category, amount: Math.round(amount) })).filter(({ amount }) => amount > 0)
    .sort((a, b) => Number(a.category === null) - Number(b.category === null) || b.amount - a.amount);
}

/** What each category costs in an ordinary month. Empty before there are two whole months. */
export function usualByCategory(trips: Trip[], key: string): Map<string, Agorot> {
  const months = wholeMonths(trips, key, 3).filter(({ total }) => total > 0);
  const usual = new Map<string, Agorot>();
  if (months.length < 2) return usual;
  for (const { category, amount } of months.flatMap(byCategory)) {
    if (category !== null) usual.set(category, (usual.get(category) ?? 0) + amount / months.length);
  }
  return usual;
}

/** The day before or after, at noon; today is right now, because a trip can't end later than that. */
export function moveDay(at: number, days: number, now: number): number {
  const date = new Date(at);
  const moved = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12).getTime();
  return moved >= now || new Date(moved).toDateString() === new Date(now).toDateString() ? now : moved;
}

/** A typed amount, in agorot. A comma before one or two last digits is a decimal point. null: not an amount. */
export function readPaid(text: string): Agorot | null {
  const plain = text.replace(/[\s₪]/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '');
  const amount = /^\d+(\.\d{1,2})?$/.test(plain) ? Math.round(Number(plain) * 100) : 0;
  return amount > 0 && amount <= MAX_BUDGET * 100 ? amount : null;
}

/** A typed monthly budget in whole shekels. null: not a budget. */
export function readBudget(text: string): number | null {
  const digits = text.replace(/[,\s₪]/g, '');
  const amount = /^\d+(\.\d+)?$/.test(digits) ? Math.round(Number(digits)) : 0;
  return amount > 0 && amount <= MAX_BUDGET ? amount : null;
}
