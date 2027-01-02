import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Match } from '@prismart/match';
import type { Prices } from '../src/shop/prices.ts';
import { addsUp, answerGap, applyReading, barcodeOf, correct, linesToRead } from '../src/trips/receipt.ts';
import type { Reading, ReadLine } from '../src/trips/receipt.ts';
import { asItems } from '../src/trips/shopping.ts';
import { finishedTrips, finishTrip, goTo, NO_TRIPS, putLine, tripById } from '../src/trips/trips.ts';
import type { Expected, Trip, TripLine, TripsState } from '../src/trips/trips.ts';
import { handle, requestFor } from '../../supabase/functions/read-receipt/index.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const [MILK, OTHER_MILK] = ['7290000000015', '7290000000022'];
const TRIP = '11111111-2222-4333-8444-555555555555';
const expect = (unit: number, rest: Partial<Expected> = {}): Expected =>
  ({ product: 'חלב תנובה 3% 1 ליטר', byWeight: false, amount: 1, unit, regular: unit, price: unit, promo: null, ...rest });
const line = (name: string, expected: Expected | null = expect(690), rest: Partial<TripLine> = {}): TripLine => ({
  id: crypto.randomUUID(), name, quantity: 1, category: 'dairy', tickedAt: NOW - 1000, code: expected && MILK, price: expected?.price ?? null,
  priceFrom: 'estimate', expected, printed: null, gap: null, ...rest,
});
const read = (item: number | null, paid: number, rest: Partial<ReadLine> = {}): ReadLine =>
  ({ name: 'חלב', barcode: null, quantity: 1, weighed: false, paid, item, ...rest });
const reading = (...lines: ReadLine[]): Reading =>
  ({ readable: true, complete: true, lines, discount: 0, total: lines.reduce((sum, { paid }) => sum + paid, 0) });
function shopped(lines: TripLine[], at = NOW, id = TRIP): TripsState {
  const open = goTo(NO_TRIPS, id, { id: 'shufersal:1', chain: 'shufersal', name: 'שופרסל' }, at - 2000);
  return finishTrip(lines.reduce((state, one) => putLine(state, id, one, at - 1000), open), id, at);
}
const after = (one: TripLine, receipt: ReadLine, matches: Match[] = []) =>
  tripById(applyReading(shopped([one]), TRIP, reading(receipt), matches, NOW), TRIP)!.lines[0]!;
const single = (anyBrand: boolean): Match[] =>
  [{ name: 'חלב', at: 1, choice: { label: 'חלב', anyBrand, byWeight: false, barcodes: [MILK], chainCodes: {} } }];

test('what was paid replaces the estimate, and a shekel is not worth a word', () => {
  const { price, priceFrom, gap, printed } = after(line('חלב'), read(1, 7.9, { name: 'חלב תנובה 3%' }));
  assert.deepEqual([price, priceFrom, gap, printed], [790, 'receipt', null, 'חלב תנובה 3%']);
  assert.equal(after(line('חלב'), read(1, 7.91)).gap, 'ask');
});

test('the reason is asked only when the receipt does not say it', () => {
  const promo = { id: '5', text: '2 ב-10' };
  const deal = expect(690, { amount: 2, regular: 1380, price: 1000, promo });
  assert.equal(after(line('חלב', deal, { quantity: 2 }), read(1, 13.8, { quantity: 2 })).gap, 'promo');
  assert.equal(after(line('חלב', deal, { quantity: 2 }), read(1, 12, { quantity: 2 })).gap, 'ask');
  assert.equal(after(line('חלב'), read(1, 9.9, { barcode: MILK })).gap, 'price', 'the same product for another price');
  assert.equal(after(line('חלב'), read(1, 9.9)).gap, 'ask');
  const other = after(line('חלב'), read(1, 9.9, { barcode: OTHER_MILK }), single(false));
  assert.deepEqual([other.gap, other.code], ['other', OTHER_MILK]);
  assert.equal(after(line('חלב'), read(1, 9.9, { barcode: OTHER_MILK }), single(true)).gap, 'product', 'any brand was asked for');
  assert.equal(after(line('חלב'), read(1, 9.9, { barcode: '7290000000016' })).code, MILK, 'a misread barcode is no barcode');
});

test('another amount than the list said is not a gap in the price', () => {
  const two = after(line('חלב', expect(690, { amount: 2, regular: 1380, price: 1380 }), { quantity: 2 }), read(1, 6.9));
  assert.deepEqual([two.gap, two.quantity, two.expected!.price], [null, 1, 690]);
  const tomatoes = after(line('עגבניות', expect(800, { byWeight: true, amount: 1000 })), read(1, 6.76, { quantity: 0.845, weighed: true }));
  assert.deepEqual([tomatoes.gap, tomatoes.quantity, tomatoes.expected!.amount], [null, 1, 845], 'the weight is in what was expected, and the list still counts');
  const steak = after(line('אנטריקוט', expect(800, { byWeight: true, amount: 1000 })), read(1, 6.76, { quantity: 0.845, weighed: true }));
  assert.equal(steak.quantity, 0.845);
});

test('reading again gives the same trip, and what was only on the receipt never returns to the list', () => {
  const state = shopped([line('חלב')]);
  const receipt = reading(read(1, 6.9), read(null, 0.1, { name: 'שקית' }), read(null, 5, { name: 'מסטיק' }), read(9, 3, { name: 'טעות' }));
  const first = applyReading(state, TRIP, receipt, [], NOW + 1);
  const trip = tripById(first, TRIP)!;
  assert.deepEqual(trip.lines.map(({ name }) => name), ['חלב', 'שקית', 'מסטיק', 'טעות']);
  assert.deepEqual([trip.total, trip.totalFrom], [1500, 'receipt']);
  assert.deepEqual(linesToRead(trip).map(({ name }) => name), ['חלב']);
  assert.deepEqual(asItems(trip).map(({ name }) => name), ['חלב']);
  assert.deepEqual(tripById(applyReading(first, TRIP, receipt, [], NOW + 2), TRIP), trip);
  const shorter = applyReading(first, TRIP, reading(read(1, 6.9), read(null, 5, { name: 'מסטיק' })), [], NOW + 3);
  assert.deepEqual(tripById(shorter, TRIP)!.lines.map(({ name }) => name), ['חלב', 'מסטיק']);
  assert.equal(applyReading(state, TRIP, { ...receipt, readable: false }, [], NOW), state);
});

test('a missing line shows in the sum', () => {
  const whole = reading(read(1, 6.9), read(2, 3));
  assert.ok(addsUp(whole));
  assert.ok(addsUp({ ...whole, discount: 2, total: 7.9 }));
  assert.ok(!addsUp({ ...whole, total: 15 }));
  assert.ok(!addsUp({ ...whole, total: null }));
  assert.ok(!addsUp({ ...whole, complete: false }));
  assert.deepEqual([MILK, `0${MILK}`, '123', null].map(barcodeOf), [MILK, MILK, null, null]);
});

const prices = (price: number, promos: Prices['promos'] = []): Prices => ({
  now: '2026-12-24T12:00',
  branches: ['shufersal:1', 'shufersal:2'].map((id) => ({ id, chain: 'shufersal', chainName: 'שופרסל', name: id, address: '', asOf: '', fresh: true, prices: [price] })),
  products: [{ code: MILK, barcode: MILK, name: 'חלב', weighted: false }], promos,
});
const past = (days: number, one: TripLine, paid: number): Trip => {
  const id = crypto.randomUUID();
  const state = shopped([one], NOW - days * DAY, id);
  return finishedTrips(applyReading(state, id, reading(read(1, paid, { barcode: MILK })), [], NOW))[0]!;
};
const at = (all: Prices) => all.branches.map(({ prices: [price] }) => price);

test('a price that was paid counts at its branch until the file changes', () => {
  const first = past(9, line('חלב'), 9.9);
  assert.deepEqual(at(correct(prices(6.9), [first], NOW)), [9.9, 6.9]);
  assert.deepEqual(at(correct(prices(7.2), [first], NOW)), [7.2, 7.2], 'the file changed');
  assert.deepEqual(at(correct(prices(6.9), [first], NOW + 25 * DAY)), [6.9, 6.9], 'too long ago');
  const asCorrected = past(5, line('חלב', expect(990)), 9.9);
  assert.deepEqual(at(correct(prices(6.9), [asCorrected, first], NOW)), [9.9, 6.9], 'a trip that was expected to cost the corrected price');
  assert.deepEqual(at(correct(prices(6.9), [past(2, line('חלב', expect(990)), 12), asCorrected, first], NOW)), [12, 6.9]);
  assert.deepEqual(at(correct(prices(6.9), [past(2, line('חלב'), 6.9), first], NOW)), [6.9, 6.9], 'the file was right again');
});

test('a promotion that was not given is not counted again at that branch', () => {
  const promo = { id: '5', description: '2 ב-10', starts: null, ends: '2099-01-01T00:00', minBasket: 0, branches: ['shufersal:1', 'shufersal:2'], products: [0], offer: { kind: 'price', qty: 2, total: 10 } } as unknown as Prices['promos'][number];
  const expected = expect(690, { amount: 1, regular: 690, price: 500, promo: { id: '5', text: '2 ב-10' } });
  const fixed = correct(prices(6.9, [promo]), [past(3, line('חלב', expected), 6.9)], NOW);
  assert.deepEqual(fixed.promos[0]!.branches, ['shufersal:2']);
  assert.deepEqual(at(fixed), [6.9, 6.9]);
  const forClub = correct({ ...prices(6.9), clubPromos: [{ ...promo, clubs: ['1'] }] }, [past(3, line('חלב', expected), 6.9)], NOW);
  assert.deepEqual(forClub.clubPromos![0]!.branches, ['shufersal:2'], 'also when it is only for a club');
});

test('an answer settles the gap, and a corrected amount is compared again', () => {
  const state = applyReading(shopped([line('חלב')]), TRIP, reading(read(1, 9.9)), [], NOW);
  const asked = tripById(state, TRIP)!.lines[0]!;
  assert.equal(tripById(answerGap(state, TRIP, asked, 'price', NOW + 1), TRIP)!.lines[0]!.gap, 'price');
  const settled = answerGap(state, TRIP, asked, 'price', NOW + 1);
  const again = (paid: number) => tripById(applyReading(settled, TRIP, reading(read(1, paid)), [], NOW + 2), TRIP)!.lines[0]!.gap;
  assert.deepEqual([again(9.9), again(10.9), again(6.9)], ['price', 'ask', null], 'the same receipt, and corrected readings');
  const right = tripById(answerGap(state, TRIP, asked, { paid: 690 }, NOW + 1), TRIP)!.lines[0]!;
  assert.deepEqual([right.price, right.gap], [690, null]);
  assert.equal(tripById(answerGap(state, TRIP, asked, { paid: 890 }, NOW + 1), TRIP)!.lines[0]!.gap, 'ask');
});

const PHOTO = 'A'.repeat(200);
const answered = { readable: true, complete: true, lines: [], discount: 0, total: 5 };
const says = (finishReason: string, text = JSON.stringify(answered)) =>
  Response.json({ candidates: [{ finishReason, content: { parts: [{ text: 'hm', thought: true }, { text }] } }] });
function server(allowed: unknown = 'ok', status = 200, ...google: (() => Response)[]) {
  const asked: string[] = [];
  const env = {
    key: 'secret' as string | undefined, supabase: 'https://x.test',
    fetch: (async (url: string) => {
      if (url.startsWith('https://x.test')) return Response.json(allowed, { status });
      asked.push(url.split('/').at(-1)!);
      return (google[asked.length - 1] ?? (() => says('STOP')))();
    }) as typeof fetch,
  };
  const post = (body: unknown) => handle(new Request('https://x.test', { method: 'POST', body: JSON.stringify(body) }), env);
  return { asked, env, post };
}

test('the function reads for members, within the daily limit, and only what makes sense', async () => {
  const lines = [{ name: 'חלב', quantity: 1, product: null }];
  const good = server();
  const response = await good.post({ photos: [PHOTO], lines });
  assert.deepEqual([response.status, await response.json(), good.asked.length], [200, answered, 1]);

  for (const body of [null, {}, { photos: [], lines }, { photos: Array(5).fill(PHOTO), lines }, { photos: ['no!'], lines }, { photos: [PHOTO], lines: [{ name: 5 }] }]) {
    assert.equal((await good.post(body)).status, 400);
  }
  assert.equal(good.asked.length, 1, 'nothing else was paid for');
  for (const [refusing, status] of [[server('limit'), 429], [server('not_a_member'), 403], [server('', 401), 403], [server('', 500), 502]] as const) {
    assert.equal((await refusing.post({ photos: [PHOTO], lines })).status, status);
    assert.equal(refusing.asked.length, 0);
  }
  const unfinished = [() => says('MAX_TOKENS'), () => says('STOP', '{'), () => Response.json({ promptFeedback: { blockReason: 'OTHER' } }), () => new Response('', { status: 400 })];
  for (const reply of unfinished) {
    const failing = server('ok', 200, reply);
    assert.deepEqual([(await failing.post({ photos: [PHOTO], lines })).status, failing.asked.length], [502, 1]);
  }
  const get = await handle(new Request('https://x.test'), { ...good.env, key: undefined });
  assert.deepEqual(await get.json(), { ready: false });
});

test('another model reads when the first has no free request left', async () => {
  const body = { photos: [PHOTO], lines: [] };
  const [none, busy] = [429, 503].map((status) => () => new Response('', { status })) as [() => Response, () => Response];
  for (const [google, status] of [[[none], 200], [[busy], 200], [[none, none], 429], [[none, busy], 502]] as const) {
    const { asked, post } = server('ok', 200, ...google);
    assert.equal((await post(body)).status, status);
    assert.equal(new Set(asked).size, 2);
  }
});

test('the photos go in their order, before the numbered list', () => {
  const { contents: [content] } = requestFor(['a', 'b'], [{ name: 'חלב', quantity: 2, product: 'חלב תנובה' }]) as { contents: { parts: { inlineData?: { data: string }; text?: string }[] }[] };
  assert.deepEqual(content!.parts.map(({ inlineData }) => inlineData?.data), ['a', 'b', undefined]);
  assert.match(content!.parts[2]!.text!, /\[\{"item":1,"name":"חלב","quantity":2,"expected":"חלב תנובה"\}\]/);
});
