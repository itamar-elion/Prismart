import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priceBasket, type Benefit } from '../src/index.ts';
import { branch, code, item, line, NOW, promo } from './helpers.ts';

const seven: Benefit = { id: 'seven', chain: 'a', off: { percent: 7 }, shownOn: 'card' };
/** One product at 60 and one at 40. */
const price = (benefits: Benefit[], promos = [] as ReturnType<typeof promo>[]) => {
  const basket = priceBasket(branch('a1', [item(1, 60), item(2, 40)], promos, 'a'), [line('x', 1, [1]), line('y', 1, [2])], { clubs: [], benefits }, NOW);
  return [basket.shelfTotal, basket.receiptTotal, basket.finalTotal];
};

test('a benefit on the card lowers the final total but not the receipt', () => {
  assert.deepEqual(price([seven]), [10000, 10000, 9300]);
  assert.deepEqual(price([{ ...seven, shownOn: 'receipt' }]), [10000, 9300, 9300]);
  assert.deepEqual(price([{ ...seven, chain: 'b' }]), [10000, 10000, 10000]);
});

test('benefits come after promotions', () => {
  assert.deepEqual(price([seven], [promo('p', [1], { kind: 'price', qty: 1, total: 50 })]), [9000, 9000, 8370]);
});

test('a fixed amount never takes off more than there is', () => {
  assert.deepEqual(price([{ ...seven, off: { amount: 30 } }]), [10000, 10000, 7000]);
  assert.deepEqual(price([{ ...seven, off: { amount: 300 } }]), [10000, 10000, 0]);
});

test('a monthly cap leaves only what is not used', () => {
  assert.equal(price([{ ...seven, monthlyCap: { amount: 50, used: 46.5 } }])[2], 9650);
  assert.equal(price([{ ...seven, monthlyCap: { amount: 50, used: 60 } }])[2], 10000);
});

test('excluded products get nothing and do not count towards the minimum', () => {
  const benefit = { ...seven, excludedCodes: [`0${code(2)}`] };
  assert.equal(price([benefit])[2], 10000 - 420);
  assert.equal(price([{ ...benefit, minPurchase: 60 }])[2], 10000 - 420);
  assert.equal(price([{ ...benefit, minPurchase: 61 }])[2], 10000);
});

test('benefits on the receipt add up, but only one card pays', () => {
  const club: Benefit = { ...seven, id: 'club', off: { percent: 10 }, shownOn: 'receipt' };
  const five: Benefit = { ...seven, id: 'five', off: { percent: 5 } };
  assert.deepEqual(price([five, seven, club]), [10000, 9000, 9000 - 630]);
});
