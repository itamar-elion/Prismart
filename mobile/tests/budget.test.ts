import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, byCategory, month, monthOf, moveDay, readBudget, readPaid, sameTimeBefore, trend, usualByCategory, usualTotal } from '../src/budget/budget.ts';
import { advice, cheaperShop, regularBasket } from '../src/budget/save.ts';
import { choose, hidePlace, NOTHING_SET, settingsOf } from '../src/settings/settings.ts';
import type { Prices } from '../src/shop/prices.ts';
import { HOME, line, on, OTHER, trip } from './trips.ts';

test('a month keeps receipts and estimates apart, and says what has no price', () => {
  const trips = [
    trip(on(2026, 12, 3), 30_000),
    trip(on(2026, 12, 10), 12_000, 'estimate', [line('dairy', 12_000, { priceFrom: 'estimate' }), line('pantry', null), line('meat', null)]),
    trip(on(2026, 12, 11), null, 'estimate', [line('bread', null)]),
    trip(on(2026, 12, 12), 5_000, 'receipt', [line('bread', null)]),
    trip(on(2026, 11, 30), 99_000),
  ];
  const { total, receipt, estimate, unpricedItems, unpricedTrips, trips: own } = month(trips, '2026-12');
  assert.deepEqual([total, receipt, estimate], [47_000, 35_000, 12_000]);
  assert.deepEqual([unpricedTrips, unpricedItems], [1, 2], 'what a receipt covers needs no price of its own');
  assert.deepEqual(own.map(({ finishedAt }) => new Date(finishedAt).getDate()), [12, 11, 10, 3]);
});

test('months cross the year', () => {
  assert.deepEqual([addMonths('2026-12', 1), addMonths('2026-01', -1), addMonths('2026-03', -14)], ['2027-01', '2025-12', '2025-01']);
});

test('the trend starts with the first trip and shows an empty month between two others', () => {
  const trips = [trip(on(2026, 9, 20), 100), trip(on(2026, 11, 5), 300)];
  assert.deepEqual(trend(trips, '2026-12').map(({ key, total }) => [key, total]), [['2026-09', 100], ['2026-10', 0], ['2026-11', 300], ['2026-12', 0]]);
  assert.deepEqual(trend([], '2026-12').map(({ key }) => key), ['2026-12']);
});

test('the month the app was first used in is not an ordinary month', () => {
  const trips = [trip(on(2026, 10, 28), 5_000), trip(on(2026, 12, 2), 9_000)];
  assert.equal(usualTotal(trips, '2026-12'), null);
  assert.equal(sameTimeBefore(trips.slice(0, 1), on(2026, 11, 29)), null);
  trips.push(trip(on(2026, 11, 3), 80_000), trip(on(2026, 11, 25), 40_000));
  assert.equal(usualTotal(trips, '2026-12'), 120_000);
  assert.equal(sameTimeBefore(trips, on(2026, 12, 10)), 80_000);
});

test('the last day of a short month is compared with all of a longer one', () => {
  const trips = [trip(on(2025, 12, 1), 1), trip(on(2026, 1, 5), 100), trip(on(2026, 1, 31), 50)];
  assert.equal(sameTimeBefore(trips, on(2026, 2, 27)), 100);
  assert.equal(sameTimeBefore(trips, on(2026, 2, 28)), 150);
});

test('the categories add up to the total', () => {
  const trips = [
    trip(1, 9_000, 'receipt', [line('dairy', 6_000), line('meat', 4_000)]), // 10% off the purchase
    trip(2, 5_000, 'receipt', [line('dairy', 2_000), line('bread', null)]),
    trip(3, null, 'estimate', [line('pets', null)]),
  ];
  assert.deepEqual(byCategory({ trips }), [
    { category: 'dairy', amount: 7_400 }, { category: 'meat', amount: 3_600 }, { category: null, amount: 3_000 },
  ]);
});

test('an ordinary month of a category takes two whole months, and counts the ones without it', () => {
  const trips = [trip(on(2026, 8, 1), 1), trip(on(2026, 11, 3), 4_000, 'receipt', [line('snacks', 4_000)])];
  trips.push(trip(on(2026, 10, 3), 2_000, 'receipt', [line('dairy', 2_000)]));
  assert.deepEqual([...usualByCategory(trips, '2026-12')], [['snacks', 2_000], ['dairy', 1_000]]);
  assert.equal(usualByCategory(trips, '2026-11').size, 0);
});

test('a budget is typed in any ordinary way', () => {
  assert.deepEqual(['2400', ' 2,400 ₪', '2400.4'].map(readBudget), [2400, 2400, 2400]);
  for (const text of ['', '0', '-5', 'x', '1.2.3', '100001']) assert.equal(readBudget(text), null, text);
});

test('an amount that was paid keeps its agorot', () => {
  assert.deepEqual(['85', '85.5', '85,50', '1,234.56', ' 12.30 ₪'].map(readPaid), [8_500, 8_550, 8_550, 123_456, 1_230]);
  for (const text of ['', '0', '-5', 'x', '1.2.3', '1.234', '100001']) assert.equal(readPaid(text), null, text);
});

test('days are counted by the calendar, and never pass today', () => {
  const now = new Date(2026, 11, 1, 8, 30).getTime();
  assert.equal(moveDay(now, 1, now), now);
  const before = moveDay(now, -1, now);
  assert.equal(monthOf(before), '2026-11');
  assert.equal(moveDay(before, 1, now), now);
});

const NOW = on(2026, 12, 24);
const OIL = '7290000066318';
const oil = (price: number, rest = {}) => line('pantry', price, { name: 'שמן זית', code: OIL, ...rest });

test('the same product for less in another shop, only when receipts say so', () => {
  const trips = [trip(on(2026, 12, 1), 6_000, 'receipt', [oil(3_000)], OTHER), trip(on(2026, 12, 20), 8_000, 'receipt', [oil(8_000, { quantity: 2 })])];
  const [only, ...rest] = advice(trips, NOW);
  assert.equal(rest.length, 0);
  assert.equal(only!.title, 'שמן זית: שילמתם פחות בצמרות התחנה');
  assert.match(only!.saving!, /20\.00/);
  assert.match(only!.text, /20\.12.*1\.12.*אולי במבצע/, 'both dates, and that it was once');
  assert.equal(only!.from, 'receipt');

  const guessed = [trips[0]!, trip(on(2026, 12, 20), 8_000, 'estimate', [oil(8_000, { quantity: 2, priceFrom: 'estimate' })])];
  assert.deepEqual(advice(guessed, NOW), []);
  assert.deepEqual(advice(trips, on(2027, 6, 1)), [], 'old prices say nothing about today');
});

test('a code of one chain is not the same product in another', () => {
  const own = (price: number) => line('produce', price, { code: '3329' });
  const trips = [trip(on(2026, 12, 1), 1_000, 'receipt', [own(1_000)], OTHER), trip(on(2026, 12, 20), 9_000, 'receipt', [own(9_000)])];
  assert.deepEqual(advice(trips, NOW), []);
});

test('a price that rose, but not one that came back from a sale', () => {
  const at = (day: number, price: number) => trip(on(2026, 12, day), price, 'receipt', [oil(price)]);
  assert.deepEqual(advice([at(1, 3_000), at(8, 3_000), at(15, 3_600)], NOW).map(({ title }) => title), ['שמן זית: המחיר עלה']);
  assert.deepEqual(advice([at(1, 3_000), at(8, 2_000), at(12, 3_000), at(15, 3_000)], NOW), []);
  assert.deepEqual(advice([at(8, 2_000), at(15, 3_000)], NOW), [], 'one earlier price may have been a sale');
});

test('a category that passed its ordinary month', () => {
  const at = (month: number, price: number, from: 'receipt' | 'estimate' = 'receipt') =>
    trip(on(2026, month, 5), price, from, [line('snacks', price, { priceFrom: from })]);
  const before = [at(8, 1), at(9, 10_000), at(10, 10_000), at(11, 10_000)];
  assert.deepEqual(advice([...before, at(12, 11_000)], NOW), []);
  assert.deepEqual(advice([...before, at(12, 16_000)], NOW).map(({ key, from }) => [key, from]), [['category:snacks', 'receipt']]);
  assert.equal(advice([...before, at(12, 16_000, 'estimate')], NOW)[0]!.from, 'estimate');
});

const CODES = [OIL, '10900035187', '3400500', '3402809'];
const regular = [1, 8, 15].map((day) => trip(on(2026, 12, day), 1, 'estimate',
  CODES.map((code) => line('pantry', 1, { code, quantity: code === OIL ? 2 : 1, priceFrom: 'estimate' }))));
const branch = (id: string, prices: (number | null)[]) => ({
  id, chain: id.split(':')[0]!, chainName: 'רשת', name: id, address: '', asOf: '2026-12-24T06:00', fresh: true, prices,
});
const prices = (...branches: Prices['branches']): Prices => ({
  now: '2026-12-24T10:00', branches, promos: [], products: CODES.map((code) => ({ code, barcode: code, name: code, weighted: false })),
});

test('the regular basket is what was bought at least twice, where the household usually shops', () => {
  const once = trip(on(2026, 12, 20), 1, 'estimate', [line('pantry', 1, { code: '99' })], OTHER);
  const basket = regularBasket([...regular, once], NOW)!;
  assert.equal(basket.shop, HOME.id);
  assert.deepEqual(basket.lines.map(({ id, quantity }) => [id, quantity]), CODES.map((code) => [code, code === OIL ? 2 : 1]));
  assert.equal(regularBasket([once], NOW), null);
});

test('another shop is compared only on what both sell', () => {
  const basket = regularBasket(regular, NOW)!;
  const settings = settingsOf(NOTHING_SET);
  const home = branch(HOME.id, [20, 20, 20, 50]);
  const cheap = prices(home, branch(OTHER.id, [10, 10, 10, null]), branch('x:1', [1, null, null, null]));
  const found = cheaperShop(basket, cheap, settings)!;
  assert.equal(found.key, `shop:${OTHER.id}`);
  assert.match(found.saving!, /40/, 'the product it lacks is not a saving');
  assert.equal(found.from, 'estimate');

  assert.equal(cheaperShop(basket, cheap, settingsOf(choose(NOTHING_SET, 'leastSaving', 41, 1))), null);
  assert.equal(cheaperShop(basket, cheap, settingsOf(hidePlace(NOTHING_SET, { id: 'tzamarot', name: 'x' }, 1))), null);
  assert.equal(cheaperShop(basket, prices(branch(OTHER.id, [1, 1, 1, 1])), settings), null, 'no price at the usual shop today');
});
