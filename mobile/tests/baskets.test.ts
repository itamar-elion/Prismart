import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Choice } from '@prismart/match';
import { addItem, buy, EMPTY, setMatch, setPlace, view } from '../src/list/list.ts';
import type { ListState } from '../src/list/list.ts';
import { NOTHING_SET, settingsOf } from '../src/settings/settings.ts';
import { answerFor, basketAt } from '../src/shop/answer.ts';
import { basketLines, categoryBaskets, covers, guessFrom, placeBaskets, priceOf, sumOf, toGuess } from '../src/shop/baskets.ts';
import type { Prices } from '../src/shop/prices.ts';

const one = (code: string): Choice => ({ label: code, anyBrand: false, byWeight: false, barcodes: [code], chainCodes: {} });
const branch = (name: string, prices: (number | null)[]) =>
  ({ id: `a:${name}`, chain: 'a', chainName: 'רשת', name, address: '', asOf: '2026-06-15T06:00', fresh: true, prices });
/** Milk, soap, tomato. */
const PRICES: Prices = {
  now: '2026-06-15T10:00',
  branches: [branch('זול', [5, 20, 4]), branch('יקר', [8, 9, 3])],
  products: ['1', '2', '3'].map((code) => ({ code, barcode: code, name: `מוצר ${code}`, weighted: false })),
  promos: [],
};
const own = settingsOf(NOTHING_SET);

function shopping(): ListState {
  let state = EMPTY;
  for (const [id, name, category] of [['m', 'חלב', 'dairy'], ['s', 'סבון', 'cleaning'], ['x', 'קפה', 'pantry'], ['t', 'עגבניה', 'produce']] as const) {
    state = addItem(state, id, 1, { name, quantity: 1, category });
  }
  state = setPlace(state, 'produce', 'הירקן', 1);
  return setMatch(setMatch(state, 'חלב', one('1'), 1), 'סבון', one('2'), 1);
}
const GUESSES = new Map([['t', one('3')], ['x', one('1')]]);

test('every item is in one basket, and the baskets add up to the whole plan', () => {
  const list = view(shopping());
  const baskets = placeBaskets(list);
  assert.deepEqual(baskets.map(({ place, items }) => [place, items.map(({ id }) => id).sort()]), [[null, ['m', 's', 'x']], ['הירקן', ['t']]]);
  const costs = baskets.map((basket) => priceOf(basket, list.matches, GUESSES, PRICES, own));
  assert.deepEqual(costs.map(({ total, shop, uncounted }) => [total, shop?.name, uncounted]), [[1700, 'יקר', 1], [300, 'יקר', 0]],
    'a guess prices a regular shop, and never the supermarket');
  assert.deepEqual(sumOf(costs), { total: 2000, uncounted: 1 });
  assert.deepEqual(sumOf([{ total: null, shop: null, uncounted: 2 }]), { total: null, uncounted: 2 }, 'unknown is not zero');
});

test('each category of the supermarket is compared by itself', () => {
  const list = view(shopping());
  const parts = categoryBaskets(list);
  assert.deepEqual(parts.map(({ category }) => category), ['dairy', 'pantry', 'cleaning']);
  const cost = (key: string) => priceOf(parts.find(({ category }) => category === key)!, list.matches, GUESSES, PRICES, own);
  assert.deepEqual([cost('dairy').shop!.name, cost('cleaning').shop!.name, cost('pantry').total], ['זול', 'יקר', null]);
  let alone = EMPTY;
  for (const id of ['a', 'b']) alone = addItem(alone, id, 1, { name: id, quantity: 1, category: 'dairy' });
  assert.deepEqual(categoryBaskets(view(alone)), []);
});

test('a stop of a split is priced at its own branch', () => {
  const list = view(shopping());
  const trip = { main: 'רשת זול', second: 'רשת יקר', moved: ['s'] };
  const stops = placeBaskets(list, trip);
  assert.equal(new Set(stops.map(({ key }) => key)).size, 3);
  assert.deepEqual(stops.map((stop) => priceOf(stop, list.matches, GUESSES, PRICES, own).total), [500, 900, 300]);
  const gone = placeBaskets(list, { ...trip, main: 'סניף שנסגר' })[0]!;
  assert.equal(priceOf(gone, list.matches, GUESSES, PRICES, own).total, null);
});

test('only what is still to buy at a regular shop and has no product is guessed', () => {
  let state = shopping();
  assert.deepEqual(toGuess(view(state)).map(({ id }) => id), ['t']);
  const chosen = view(setMatch(state, 'עגבניה', one('1'), 2));
  assert.deepEqual(toGuess(chosen), []);
  const basket = placeBaskets(chosen).find(({ place }) => place)!;
  assert.deepEqual(basketLines(basket, chosen.matches, GUESSES).lines[0]!.barcodes, ['1'], 'a choice wins over a guess');
  const refused = view(setMatch(state, 'עגבניה', null, 2));
  assert.deepEqual(basketLines(placeBaskets(refused)[1]!, refused.matches, GUESSES).lines[0]!.barcodes, ['3']);
  state = buy(state, view(state).items.find(({ id }) => id === 't')!, 5);
  assert.deepEqual(toGuess(view(state)), []);
  assert.equal(guessFrom({ options: [], anyBrand: null }), null);
});

test('the basket at any branch is what the comparison said it costs there', () => {
  const list = view(shopping());
  const lines = basketLines(placeBaskets(list)[0]!, list.matches, GUESSES);
  const { options } = answerFor(lines, PRICES, own);
  assert.deepEqual(options.map(({ shop }) => shop.name), ['יקר', 'זול']);
  for (const { shop, row } of options) assert.equal(basketAt(shop.id, lines, PRICES, own)!.basket.finalTotal, row.finalTotal);
  assert.equal(basketAt('a:none', lines, PRICES, own), null);
});

test('prices are asked for again only when something new is on the list', () => {
  const asked = { barcodes: ['1', '2'], codes: { a: ['7'] } };
  assert.ok(covers(asked, { barcodes: ['2'], codes: {} }));
  assert.ok(covers(asked, { barcodes: [], codes: { a: ['7'] } }));
  assert.ok(!covers(asked, { barcodes: ['3'], codes: {} }));
  assert.ok(!covers(asked, { barcodes: ['1'], codes: { b: ['7'] } }));
});
