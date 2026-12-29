import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTHING_SET, settingsOf } from '../src/settings/settings.ts';
import { answerFor, divide } from '../src/shop/answer.ts';
import { BRANCH_POINTS } from '../src/shop/branchPoints.ts';
import { movedAtFirst, shopBaskets } from '../src/shop/compare.ts';
import { areaOf, farText, metersTo } from '../src/shop/near.ts';
import type { Prices } from '../src/shop/prices.ts';
import { lacking } from '../src/shop/text.ts';
import { goodOf, sample, spots } from '../src/ui/goods.ts';

const shop = (id: string, prices: (number | null)[]) => ({
  id, chain: id.split(':')[0]!, chainName: 'רשת', name: id, address: '', asOf: '2026-06-15T06:00', fresh: true, prices,
});
const pricesOf = (...branches: Prices['branches']): Prices => ({
  now: '2026-06-15T10:00', branches, promos: [],
  products: ['71', '72', '73'].map((code) => ({ code, barcode: code, name: code, weighted: false })),
});
const lines = ['71', '72', '73', '99'].map((code) => ({ id: code, quantity: 1, barcodes: [code] }));
const list = { lines, fixedLines: [], unmatched: [], weightAssumed: [], estimated: [] };
const settings = settingsOf(NOTHING_SET);
const ids = (all: { shop: { id: string } }[]) => all.map((one) => one.shop.id);

test('a full basket comes before a cheaper one that lacks something, and what nobody sells is not held against it', () => {
  const answer = answerFor(list, pricesOf(shop('a:1', [1, 1, null]), shop('b:1', [30, 30, 30]), shop('c:1', [20, 20, 20])), settings);
  assert.equal(answer.best!.shop.id, 'c:1');
  const { full, almost } = shopBaskets(answer, null, 'cheap');
  assert.deepEqual([ids(full), ids(almost), almost[0]!.missing], [['c:1', 'b:1'], ['a:1'], ['73']]);
});

test('when no basket is full, the fullest is first, and the rest of it is offered at another shop', () => {
  const answer = answerFor(list, pricesOf(shop('a:1', [25, null, null]), shop('b:1', [30, 30, null]), shop('c:1', [null, null, 9])), settings);
  assert.deepEqual([answer.best!.shop.id, answer.split, answer.rest], ['b:1', null, { shop: answer.rest!.shop, ids: ['73'] }]);
  assert.equal(answer.rest!.shop.id, 'c:1');
  assert.deepEqual(ids(shopBaskets(answer, null, 'cheap').almost)[0], 'b:1');
  assert.deepEqual(movedAtFirst(answer, (id) => id === '73'), ['73']);
  assert.equal(answerFor(list, pricesOf(shop('b:1', [30, 30, null]), shop('c:1', [null, null, 9])), { ...settings, secondStop: false }).rest, null);
});

test('items move between the two baskets, and only what both sell counts as a saving', () => {
  const prices = pricesOf(shop('a:1', [10, 20, null]), shop('b:1', [15, 5, 7]));
  const both = divide({ main: 'a:1', second: 'b:1' }, ['72', '73'], list, prices, settings)!;
  assert.deepEqual([both.split.main.finalTotal, both.split.second.finalTotal, both.split.saving], [1000, 1200, 1500]);
  assert.deepEqual([both.prices.main.get('71'), both.prices.second.get('71'), both.prices.main.get('73'), both.prices.second.get('73')], [1000, 1500, undefined, 700]);
  const none = divide({ main: 'a:1', second: 'b:1' }, [], list, prices, settings)!;
  assert.deepEqual([none.split.main.finalTotal, none.split.second.finalTotal, none.split.saving], [3000, 0, 0]);
  assert.equal(divide({ main: 'a:1', second: 'x:1' }, [], list, prices, settings), null);
});

test('by distance, and a branch whose place is unknown is last and has no distance', () => {
  BRANCH_POINTS['near:1'] = [31.75, 35.21];
  BRANCH_POINTS['far:1'] = [31.79, 35.19];
  const answer = answerFor(list, pricesOf(shop('unknown:1', [1, 1, 1]), shop('far:1', [2, 2, 2]), shop('near:1', [3, 3, 3])), settings);
  const from = { lat: 31.751, lng: 35.21 };
  assert.deepEqual(ids(shopBaskets(answer, from, 'near').full), ['near:1', 'far:1', 'unknown:1']);
  assert.deepEqual(ids(shopBaskets(answer, from, 'cheap').full), ['unknown:1', 'far:1', 'near:1']);
  assert.equal(metersTo(from, { id: 'unknown:1' }), null);
  assert.equal(metersTo(null, { id: 'near:1' }), null);
  delete BRANCH_POINTS['near:1'];
  delete BRANCH_POINTS['far:1'];
});

test('distances and counts in words', () => {
  assert.deepEqual([20, 640, 949, 960, 2449].map(farText), ['100 מ׳', '600 מ׳', '900 מ׳', '1.0 ק״מ', '2.4 ק״מ']);
  assert.deepEqual([lacking(1), lacking(2)], ['חסר מוצר אחד', 'חסרים שני מוצרים']);
});

test('the map shows all the points, and one point still has streets around it', () => {
  assert.equal(areaOf([]), null);
  assert.deepEqual(areaOf([{ lat: 31.75, lng: 35.2 }]), { center: { lat: 31.75, lng: 35.2 }, lat: 0.01, lng: 0.01 });
  const area = areaOf([{ lat: 31.7, lng: 35.1 }, { lat: 31.8, lng: 35.3 }])!;
  assert.ok(area.lat > 0.1 && area.lng > 0.2);
});

test('every branch on the map is in or around Jerusalem', () => {
  for (const [id, [lat, lng]] of Object.entries(BRANCH_POINTS)) assert.ok(lat > 31.68 && lat < 31.9 && lng > 35.1 && lng < 35.3, id);
});

test('a drawn basket never hides that something is missing', () => {
  const many = Array.from({ length: 30 }, (_, i) => i);
  assert.deepEqual([sample(many, [99]).there.length, sample(many, [99]).missing], [11, [99]]);
  assert.deepEqual([sample([1], many).there.length, sample([1], many).missing.length], [1, 11]);
  assert.deepEqual([sample(many, []).there.length, sample([1, 2], [3])], [12, { there: [1, 2], missing: [3] }]);
  for (let count = 0; count <= 12; count++) assert.equal(spots(count).length, count);
  for (const { x, size } of spots(12)) assert.ok(x >= 0 && x + size <= 100);
});

test('a thing is drawn by its name, and otherwise by its category', () => {
  const drawn = (name: string, category: string) => goodOf({ name, category });
  assert.notEqual(drawn('ביצים', 'dairy'), drawn('חלב', 'dairy'));
  assert.equal(drawn('מלח למדיח', 'other'), drawn('משהו', 'other'));
  assert.equal(drawn('x', 'no such category'), drawn('y', 'other'));
});
