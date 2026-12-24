import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Offer, Promo } from '@prismart/prices';
import { priceBasket, type Household } from '../src/index.ts';
import { allocate, share, toAgorot } from '../src/money.ts';
import { applyAlone, applyDeal, toDeal, totalTogether } from '../src/deals.ts';
import { branch, code, item, line, NOBODY, NOW, promo, random } from './helpers.ts';

const total = (quantity: number, price: number, offer: Offer, rest: Partial<Promo> = {}, household = NOBODY, now = NOW) =>
  priceBasket(branch('a', [item(1, price)], [promo('p', [1], offer, rest)]), [line('x', quantity, [1])], household, now).shelfTotal;

test('money is rounded once, to whole agorot', () => {
  assert.equal(toAgorot(1.005), 101);
  assert.equal(toAgorot(19.9), 1990);
  assert.equal(share(1050, 3333), 350);
  assert.deepEqual(allocate(1000, [1, 1, 1]), [333, 333, 334]);
  const prices = Array.from({ length: 10 }, (_, i) => item(i + 1, 0.1));
  assert.equal(priceBasket(branch('a', prices), prices.map((_, i) => line(`l${i}`, 1, [i + 1])), NOBODY, NOW).finalTotal, 100);
});

test('any brand takes the cheapest product, one barcode only that one', () => {
  const shop = branch('a', [item(1, 9), item(2, 7), item(3, 8)]);
  const basket = priceBasket(shop, [line('any', 2, [1, 2, 3]), line('exact', 1, [1])], NOBODY, NOW);
  assert.deepEqual(basket.lines.map((l) => [l.lineId, l.code, l.price]), [['any', code(2), 1400], ['exact', code(1), 900]]);
});

test('a dearer product wins when its promotion makes it cheaper', () => {
  const shop = branch('a', [item(1, 10), item(2, 8)], [promo('p', [1], { kind: 'price', qty: 2, total: 12 })]);
  assert.equal(priceBasket(shop, [line('x', 2, [1, 2])], NOBODY, NOW).lines[0]!.code, code(1));
  assert.equal(priceBasket(shop, [line('x', 1, [1, 2])], NOBODY, NOW).lines[0]!.code, code(2));
});

test('equal prices are settled by code, whatever the order of the file', () => {
  for (const items of [[item(1, 5), item(2, 5)], [item(2, 5), item(1, 5)]]) {
    assert.equal(priceBasket(branch('a', items), [line('x', 1, [2, 1])], NOBODY, NOW).lines[0]!.code, code(1));
  }
});

test('3 for 20, with leftovers at the regular price', () => {
  const offer: Offer = { kind: 'price', qty: 3, total: 20 };
  assert.deepEqual([1, 2, 3, 4, 6, 7].map((n) => total(n, 8, offer)), [800, 1600, 2000, 2800, 4000, 4800]);
  assert.equal(total(3, 6, offer), 1800, 'never dearer than without it');
});

test('2+1, and second at half price', () => {
  assert.deepEqual([2, 3, 5, 6].map((n) => total(n, 10, { kind: 'more', qty: 2, get: 1, percent: 100 })), [2000, 2000, 4000, 4000]);
  assert.deepEqual([1, 2, 3, 4].map((n) => total(n, 10, { kind: 'more', qty: 1, get: 1, percent: 50 })), [1000, 1500, 2500, 3000]);
});

test('percent off is rounded for each unit', () => {
  assert.equal(total(3, 9.99, { kind: 'percent', percent: 33.33 }), 3 * 666);
});

test('a promotion applies only between its start and its end', () => {
  const half: Offer = { kind: 'percent', percent: 50 };
  const at = (now: string) => total(1, 10, half, { starts: '2026-06-10T08:00', ends: '2026-06-20T22:00' }, NOBODY, now);
  assert.deepEqual(['2026-06-10T07:59', '2026-06-10T08:00', '2026-06-20T22:00', '2026-06-20T22:01'].map(at), [1000, 500, 500, 1000]);
  assert.equal(total(1, 10, half, { starts: null }), 500);
});

test('a club promotion needs that club at that chain', () => {
  const half: Offer = { kind: 'percent', percent: 50 };
  const member = (chain: string, club: string): Household => ({ clubs: [{ chain, club }], benefits: [] });
  assert.equal(total(1, 10, half, { clubs: ['7'] }), 1000);
  assert.equal(total(1, 10, half, { clubs: ['3', '7'] }, member('a', '7')), 500);
  assert.equal(total(1, 10, half, { clubs: ['7'] }, member('b', '7')), 1000);
  assert.equal(total(1, 10, half, { clubs: ['?'] }, member('a', '?')), 1000, 'not said who it is for');
});

test('a basket condition is measured before the promotions that have one', () => {
  const shop = branch('a', [item(1, 30), item(2, 70)], [promo('p', [1], { kind: 'price', qty: 1, total: 10 }, { minBasket: 100 })]);
  const basket = priceBasket(shop, [line('x', 1, [1]), line('y', 1, [2])], NOBODY, NOW);
  assert.equal(basket.shelfTotal, 8000);
  assert.equal(priceBasket(shop, [line('x', 2, [1])], NOBODY, NOW).shelfTotal, 6000);
});

test('two lines of the same product share one promotion', () => {
  const shop = branch('a', [item(1, 8), item(2, 9)], [promo('p', [1], { kind: 'price', qty: 3, total: 18 })]);
  const basket = priceBasket(shop, [line('x', 2, [1]), line('y', 1, [1, 2])], NOBODY, NOW);
  assert.deepEqual(basket.lines.map((l) => l.price), [1200, 600]);
  assert.equal(basket.shelfTotal, 1800);
});

test('different products complete one promotion together, unless one does better alone', () => {
  const three = promo('three', [1, 2, 3], { kind: 'price', qty: 3, total: 20 });
  const lines = [line('x', 1, [1]), line('y', 1, [2]), line('z', 1, [3])];
  assert.equal(priceBasket(branch('a', [item(1, 8), item(2, 9), item(3, 10)], [three]), lines, NOBODY, NOW).shelfTotal, 2000);
  const alone = promo('alone', [3], { kind: 'price', qty: 1, total: 1 });
  const basket = priceBasket(branch('a', [item(1, 8), item(2, 9), item(3, 10)], [three, alone]), lines, NOBODY, NOW);
  assert.equal(basket.shelfTotal, 1800);
});

test('a promotion with a limit covers no more than that, and the rest pays the regular price', () => {
  const single: Offer = { kind: 'price', qty: 1, total: 4, times: 2 };
  assert.equal(total(5, 10, single), 3800);
  assert.equal(total(2, 10, single), 800);
  assert.equal(total(5, 10, { kind: 'price', qty: 2, total: 15, times: 1 }), 4500);
  assert.equal(total(4, 10, { kind: 'more', qty: 1, get: 1, percent: 100, times: 1 }), 3000);
  assert.equal(total(3, 10, { kind: 'percent', percent: 50, times: 1 }), 2500);
});

test('products of one promotion share its limit', () => {
  const both = (offer: Offer, rest: Promo[] = []) =>
    priceBasket(branch('a', [item(1, 10), item(2, 9)], [promo('p', [1, 2], offer), ...rest]), [line('x', 2, [1]), line('y', 2, [2])], NOBODY, NOW).shelfTotal;
  assert.equal(both({ kind: 'price', qty: 1, total: 4, times: 2 }), 800 + 1800);
  assert.equal(both({ kind: 'percent', percent: 50, times: 3 }), 1000 + 450 + 900);
  // The second product does better with its own promotion, and leaves the limit to the first.
  assert.equal(both({ kind: 'price', qty: 1, total: 4, times: 2 }, [promo('q', [2], { kind: 'price', qty: 1, total: 5 })]), 800 + 1000);
});

test('by weight, a promotion with a limit is not counted: the limit is not said in kilograms', () => {
  const shop = branch('a', [item(1, 10, { weighted: true })], [promo('p', [1], { kind: 'percent', percent: 50, times: 2 })]);
  assert.equal(priceBasket(shop, [line('x', 1, [1], { byWeight: true })], NOBODY, NOW).shelfTotal, 1000);
});

test('across products, the cheapest of each set is the free one', () => {
  const shop = branch('a', [item(1, 10), item(2, 6)], [promo('p', [1, 2], { kind: 'more', qty: 1, get: 1, percent: 100 })]);
  assert.deepEqual(priceBasket(shop, [line('x', 1, [1]), line('y', 1, [2])], NOBODY, NOW).lines.map((l) => l.price), [1000, 0]);
});

test('by weight: grams, the chain\'s own codes, and percentages only', () => {
  const tomatoes = item(0, 6.9, { code: '12', barcode: null, weighted: true });
  const promos = [
    promo('kilo', [], { kind: 'price', qty: 1, total: 1 }, { codes: ['12'] }),
    promo('tenth', [], { kind: 'percent', percent: 10 }, { codes: ['12'] }),
  ];
  const basket = priceBasket(branch('a', [tomatoes], promos), [line('t', 1.5, [], { byWeight: true, chainCodes: { a: ['12'], b: ['99'] } })], NOBODY, NOW);
  assert.deepEqual(basket.lines, [{ lineId: 't', code: '12', amount: 1500, regular: 1035, price: 931, promoId: 'tenth' }]);
  const elsewhere = priceBasket(branch('b', [tomatoes]), [line('t', 1, ['12' as never], { byWeight: true, barcodes: ['12'] })], NOBODY, NOW);
  assert.deepEqual(elsewhere.missing, [{ lineId: 't', reason: 'notSold' }], 'an inner code is not a barcode');
});

test('a product sold by weight does not answer a line that counts units', () => {
  const shop = branch('a', [item(1, 40, { weighted: true })]);
  assert.deepEqual(priceBasket(shop, [line('x', 1, [1]), line('y', 1, [2])], NOBODY, NOW).missing, [
    { lineId: 'x', reason: 'otherMeasure' }, { lineId: 'y', reason: 'notSold' },
  ]);
});

test('a hint when one more unit costs nothing or almost nothing, and only then', () => {
  const hints = (quantity: number, price: number, offer: Offer) =>
    priceBasket(branch('a', [item(1, price)], [promo('p', [1], offer)]), [line('x', quantity, [1])], NOBODY, NOW).hints;
  const hint = (change: number) => [{ lineId: 'x', code: code(1), promoId: 'p', addUnits: 1, change }];
  assert.deepEqual(hints(2, 10, { kind: 'more', qty: 2, get: 1, percent: 100 }), hint(0));
  assert.deepEqual(hints(2, 11, { kind: 'price', qty: 3, total: 20 }), hint(-200));
  assert.deepEqual(hints(2, 9.6, { kind: 'price', qty: 3, total: 20 }), hint(80));
  assert.deepEqual(hints(2, 8, { kind: 'price', qty: 3, total: 20 }), []);
  assert.deepEqual(hints(3, 11, { kind: 'price', qty: 3, total: 20 }), [], 'already complete');
  assert.deepEqual(hints(1, 10, { kind: 'more', qty: 1, get: 1, percent: 50 }), [], 'half price is not free');
  assert.deepEqual(hints(5, 11, { kind: 'price', qty: 3, total: 20 }), hint(-200), 'the second set');
});

test('impossible input is refused', () => {
  const shop = branch('a', [item(1, 1)]);
  assert.throws(() => priceBasket(shop, [line('x', 0, [1])], NOBODY, NOW), RangeError);
  assert.throws(() => priceBasket(shop, [line('x', 1, [1]), line('x', 1, [1])], NOBODY, NOW), RangeError);
  assert.throws(() => priceBasket(shop, [line('x', 1, [1])], NOBODY, 'today'), RangeError);
});

test('the quick ways to total a deal agree with the full one', () => {
  const r = random(1);
  for (let i = 0; i < 2000; i++) {
    const limit = r.chance(0.4) ? { times: r.int(1, 3) } : {};
    const deal = toDeal(promo('p', [1], r.chance(0.4) ? { kind: 'price', qty: r.int(1, 4), total: r.int(5, 60), ...limit }
      : r.chance(0.7) ? { kind: 'more', qty: r.int(1, 3), get: r.int(1, 2), percent: r.pick([33.33, 50, 100]), ...limit }
      : { kind: 'percent', percent: r.pick([10, 33.33]), times: r.int(1, 4) }));
    const runs = Array.from({ length: r.int(1, 5) }, () => ({ price: r.int(100, 3000), units: r.int(1, 4) })).sort((a, b) => b.price - a.price);
    assert.equal(totalTogether(deal, runs.map((x) => x.price), runs.map((x) => x.units), runs.map(() => 0), 0), applyDeal(deal, runs).total);
    const [{ price, units }] = runs as [typeof runs[0]];
    const { total, times } = applyDeal(deal, [{ price, units }]);
    assert.deepEqual(applyAlone(deal, price, units), { total, times });
  }
});
