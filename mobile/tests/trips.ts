// Made-up trips for the budget tests.
import type { FinishedTrip, From, TripLine } from '../src/budget/trips.ts';

export const HOME = { id: 'keshet:1', chain: 'keshet', name: 'קשת המרכז' };
export const OTHER = { id: 'tzamarot:7', chain: 'tzamarot', name: 'צמרות התחנה' };

/** Noon, so that no time zone moves it to another day. */
export const on = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12).getTime();

let count = 0;
export function line(category: string, price: number | null, rest: Partial<TripLine> = {}): TripLine {
  return { id: `l${++count}`, name: category, quantity: 1, category, code: null, price, priceFrom: 'receipt', ...rest };
}

export function trip(finishedAt: number, total: number | null, totalFrom: From = 'receipt', lines: TripLine[] = [], shop: FinishedTrip['shop'] = HOME): FinishedTrip {
  return { id: `t${++count}`, finishedAt, shop, total, totalFrom, lines };
}
