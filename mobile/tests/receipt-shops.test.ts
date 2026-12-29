import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cheaperShop } from '../src/budget/save.ts';
import { hidePlace, NOTHING_SET, settingsOf } from '../src/settings/settings.ts';
import { answerFor } from '../src/shop/answer.ts';
import type { Prices } from '../src/shop/prices.ts';
import { basis } from '../src/shop/text.ts';
import { applyReading } from '../src/trips/receipt.ts';
import type { ReadLine } from '../src/trips/receipt.ts';
import { withReceiptShops } from '../src/trips/receiptShops.ts';
import { finishedTrips, finishTrip, goTo, NO_TRIPS, putLine } from '../src/trips/trips.ts';
import type { Trip, TripShop } from '../src/trips/trips.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 29, 12).getTime();
const [BLEACH, SOAP, TOMATO] = ['7290000000015', '7290000000022', '7290000000039'];
const STOCK: TripShop = { id: null, chain: null, name: 'ליאור עדיקה' };

const prices = (): Prices => ({
  now: '2026-12-29T12:00', promos: [],
  branches: [{ id: 'shufersal:1', chain: 'shufersal', chainName: 'שופרסל', name: 'שופרסל', address: '', asOf: '2026-12-29T06:00', fresh: true, prices: [20, 30, 5] }],
  products: [BLEACH, SOAP, TOMATO].map((code) => ({ code, barcode: code, name: code, weighted: code === TOMATO })),
});
/** A trip whose only line was bought from the list as one unit, and what its receipt says. */
function bought(days: number, receipt: Partial<ReadLine>, shop = STOCK): Trip {
  const id = crypto.randomUUID();
  const at = NOW - days * DAY;
  const open = putLine(goTo(NO_TRIPS, id, shop, at - 2000), id, {
    id: crypto.randomUUID(), name: 'אקונומיקה', quantity: 1, category: 'cleaning', tickedAt: at - 1000, code: null, price: null,
    priceFrom: 'estimate', expected: null, printed: null, gap: null,
  }, at - 1000);
  const line: ReadLine = { name: 'אקונומיקה', barcode: BLEACH, quantity: 1, weighed: false, paid: 8, item: 1, ...receipt };
  return finishedTrips(applyReading(finishTrip(open, id, at), id, { readable: true, complete: true, lines: [line], discount: 0, total: line.paid }, [], at + 1))[0]!;
}
const added = (...trips: Trip[]) => withReceiptShops(prices(), trips, NOW).branches.slice(1);

test('a shop that publishes nothing is compared by what was paid there', () => {
  const [shop, ...rest] = added(bought(9, { paid: 9 }), bought(3, { paid: 24, quantity: 3 }), bought(5, { barcode: SOAP, paid: 12 }));
  assert.equal(rest.length, 0);
  assert.deepEqual([shop!.name, shop!.prices, shop!.fresh, shop!.fromReceipts], ['ליאור עדיקה', [8, 12, null], true, true], 'the latest price, for one unit');
  assert.equal(shop!.asOf.slice(0, 10), '2026-12-24', 'the oldest of the prices that count');
  assert.match(basis(shop!, '2026-12-29T12:00'), /24\.12/);
  assert.match(shop!.id, /^[^:\s]{1,20}:1$/, 'can be hidden like any branch');
});

test('what says little about a price is left out', () => {
  assert.deepEqual(added(bought(61, {})), [], 'too long ago');
  assert.deepEqual(added(bought(1, { barcode: null })), [], 'no barcode was printed');
  assert.deepEqual(added(bought(1, { barcode: TOMATO, quantity: 0.8, weighed: true })), []);
  assert.deepEqual(added(bought(1, { paid: -8 })), [], 'something that was returned');
  assert.deepEqual(added(bought(1, {}, { ...STOCK, name: 'שופרסל' })), [], 'a branch whose prices are published');
  assert.deepEqual(added(bought(1, {}, { id: 'osherad:9', chain: 'osherad', name: 'אושר עד' })), []);
});

test('it can win, be a second stop and be hidden, but is no regular supermarket', () => {
  const all = withReceiptShops(prices(), [bought(2, {})], NOW);
  const lines = (...codes: string[]) => ({ lines: codes.map((code) => ({ id: code, quantity: 1, barcodes: [code] })), fixedLines: [] }) as unknown as Parameters<typeof answerFor>[0];
  const settings = settingsOf(NOTHING_SET);
  assert.equal(answerFor(lines(BLEACH!), all, settings).best!.shop.name, STOCK.name);
  const both = answerFor(lines(BLEACH!, SOAP!), all, { ...settings, secondStop: true, leastSaving: 10 });
  assert.deepEqual([both.best!.shop.name, both.split?.shop.name], ['שופרסל', STOCK.name]);
  const hidden = settingsOf(hidePlace(NOTHING_SET, { id: all.branches[1]!.chain, name: STOCK.name }, 1));
  assert.equal(answerFor(lines(BLEACH!), all, hidden).best!.shop.name, 'שופרסל');
  const cheap = { ...all, branches: all.branches.map((one) => (one.fromReceipts ? { ...one, prices: [1, 1, 1] } : one)) };
  const basket = { shop: 'shufersal:1', lines: [BLEACH, SOAP, TOMATO].map((code) => ({ id: code!, quantity: 1, barcodes: [code!] })) };
  assert.equal(cheaperShop(basket, cheap, settings), null);
});
