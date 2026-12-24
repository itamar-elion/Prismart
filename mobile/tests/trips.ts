// Made-up trips for the budget tests.
import type { From, Trip, TripLine } from '../src/trips/trips.ts';

export const HOME = { id: 'keshet:1', chain: 'keshet', name: 'קשת המרכז' };
export const OTHER = { id: 'tzamarot:7', chain: 'tzamarot', name: 'צמרות התחנה' };

/** Noon, so that no time zone moves it to another day. */
export const on = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12).getTime();

let count = 0;
export function line(category: string, price: number | null, rest: Partial<TripLine> = {}): TripLine {
  return { id: `l${++count}`, name: category, quantity: 1, category, tickedAt: 0, code: null, price, priceFrom: 'receipt', expected: null, printed: null, gap: null, ...rest };
}

export function trip(finishedAt: number, total: number | null, totalFrom: From = 'receipt', lines: TripLine[] = [], shop: Trip['shop'] = HOME): Trip {
  return { id: `t${++count}`, startedAt: finishedAt, finishedAt, shop, total, totalFrom, lines };
}
