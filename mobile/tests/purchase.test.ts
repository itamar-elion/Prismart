import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { addItem, buy, confirm, EMPTY, toSend, view } from '../src/list/list.ts';
import type { Snapshot } from '../src/list/list.ts';
import type { Purchase } from '../src/runout/suggest.ts';
import { alreadyThere, broughtHome, draftOf, knownNames, lacksLines, learnPurchase, readDay, recordPurchase } from '../src/trips/purchase.ts';
import type { DraftLine } from '../src/trips/purchase.ts';
import type { Reading, ReadLine } from '../src/trips/receipt.ts';
import { addPaidTrip, finishedTrips, isRecorded, NO_TRIPS, tripsModel } from '../src/trips/trips.ts';
import type { Answer } from '../src/trips/trips.ts';
import { openDatabase } from './database.ts';

let on: Awaited<ReturnType<typeof openDatabase>>;
before(async () => { on = await openDatabase(); });

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
/** Noon of three days ago. */
const AT = new Date(NOW - 3 * DAY).setHours(12, 0, 0, 0);
const SHOP = { id: null, chain: null, name: 'מכולת השכונה' };
const read = (name: string, paid: number, item: number | null = null, rest: Partial<ReadLine> = {}): ReadLine =>
  ({ name, barcode: null, quantity: 1, weighed: false, paid, item, ...rest });
const reading = (...lines: ReadLine[]): Reading => ({ readable: true, complete: true, lines, discount: 0, total: 50 });
const draft = (name: string, price: number, rest: Partial<DraftLine> = {}): DraftLine =>
  ({ key: 0, name, printed: name, quantity: 1, weighed: false, category: 'other', code: null, price, ...rest });
const ids = () => crypto.randomUUID();
const purchase = (name: string, at: number, category = 'other'): Purchase => ({ id: ids(), name, quantity: 1, category, at });
const list = (...names: string[]) => names.reduce((state, name) => addItem(state, ids(), AT - DAY, { name, quantity: 1, category: 'dairy' }), EMPTY);

test('a receipt line takes the name and the category that the household knows it by', () => {
  const known = knownNames(view(list('חלב', 'יוגורט')).items, [purchase('חלב', AT), purchase('2 קילו עגבניות', AT, 'produce')]);
  assert.deepEqual(known.map(({ name }) => name), ['חלב', 'יוגורט', 'עגבניות'], 'each once, and without an amount');
  const lines = draftOf(reading(read('חלב תנ 3% קרט', 7.1, 1), read('יוגורט תות', 5, 2), read('יוגורט אפרסק', 5, 2), read('במבה אסם', 4.5), read('?', 1, 99)), known);
  assert.deepEqual(lines.map(({ name }) => name), ['חלב', 'יוגורט תות', 'יוגורט אפרסק', 'במבה אסם', '?']);
  assert.deepEqual([lines[0]!.category, lines[0]!.printed, lines[0]!.price], ['dairy', 'חלב תנ 3% קרט', 710]);
});

test('the purchase is a finished trip with its products, and the server keeps it as it is', async () => {
  const owner = await on.person();
  const home = ids();
  await on.call(owner, 'create_household', home);
  const lines = [draft('חלב', 710), draft('עגבניות', 676, { weighed: true, quantity: 0.845 }), draft('זיכוי', -300)];
  const state = recordPurchase(NO_TRIPS, ids(), { shop: SHOP, at: AT, total: 1086, lines }, NOW);
  const [trip] = finishedTrips(state);
  assert.deepEqual([trip!.total, trip!.totalFrom, trip!.finishedAt, isRecorded(trip!), lacksLines(trip!)], [1086, 'receipt', AT, true, false]);
  assert.deepEqual(trip!.lines.map(({ name, price }) => [name, price]), [['חלב', 710], ['845 גרם עגבניות', 676], ['זיכוי', -300]]);
  const changes = tripsModel.toSend(state);
  const saved = tripsModel.confirm(state, changes.length, await on.call<Answer>(owner, 'sync_trips', home, changes));
  assert.deepEqual(finishedTrips(saved), finishedTrips(state));
});

test('a purchase that was added by hand gets its products, and stays one', () => {
  const id = ids();
  const byHand = addPaidTrip(NO_TRIPS, id, SHOP, AT, 5000, NOW - 1000);
  assert.ok(lacksLines(finishedTrips(byHand)[0]!));
  const all = finishedTrips(recordPurchase(byHand, id, { shop: { ...SHOP, name: 'אחר' }, at: NOW, total: 5010, lines: [draft('חלב', 710)] }, NOW));
  assert.deepEqual(all.map(({ shop, finishedAt, total, lines }) => [shop.name, finishedAt, total, lines.length]), [[SHOP.name, AT, 5010, 1]]);
});

test('what was brought home leaves the list, and the rest is remembered as bought that day', async () => {
  const owner = await on.person();
  const home = ids();
  await on.call(owner, 'create_household', home);
  // Cheese was needed again after the purchase, and bread was already ticked that day.
  let state = addItem(list('חלב', 'לחם', 'אורז'), ids(), AT + DAY, { name: 'גבינה', quantity: 1, category: 'dairy' });
  state = buy(state, view(state).items.find(({ name }) => name === 'לחם')!, AT - 1000);
  const lines = [
    draft('חלב', 710), draft('גבינה', 900), draft('לחם', 800), draft('קפה', 2000), draft('ביצים', 1500), draft('שקית', 10), draft('שקיות אשפה', 1200),
    draft('החזר', -300), draft('עגבניות', 676, { weighed: true, quantity: 0.845 }), draft('אנטריקוט', 9000, { weighed: true, quantity: 1.2 }),
  ];
  assert.deepEqual(broughtHome(view(state).items, lines, AT).map(({ name }) => name), ['חלב']);
  const next = learnPurchase(state, lines, AT, [purchase('קפה', AT - 2 * 60 * 1000)], ids, NOW);
  assert.deepEqual(view(next).items.map(({ name }) => name).sort(), ['אורז', 'גבינה', 'לחם']);

  const saved = confirm(next, next.queue.length, await on.call<Snapshot>(owner, 'sync_list', home, toSend(next)));
  assert.deepEqual(saved.items.map(({ name }) => name).sort(), ['אורז', 'גבינה', 'לחם'], 'nothing new appears on the list');
  const bought = await on.as<{ name: string; quantity: string; bought_at: Date }>(owner, 'select name, quantity, bought_at from public.purchases order by name');
  assert.deepEqual(bought.map(({ name, quantity }) => `${name} ${Number(quantity)}`).sort(),
    ['אנטריקוט 1', 'ביצים 1', 'גבינה 1', 'חלב 1', 'לחם 1', 'עגבניות 0.85', 'שקיות אשפה 1']);
  assert.ok(bought.every(({ bought_at }) => bought_at.toDateString() === new Date(AT).toDateString()));
});

test('the same purchase twice is noticed', () => {
  const trips = finishedTrips(addPaidTrip(NO_TRIPS, ids(), SHOP, AT, 5000, NOW));
  const same = (shop: string, at: number, total: number) => alreadyThere(trips, { shop: { ...SHOP, name: shop }, at, total }) !== undefined;
  assert.ok(same(SHOP.name, AT, 100));
  assert.ok(same('אחר', AT + 1000, 5050));
  assert.ok(!same('אחר', AT, 9000));
  assert.ok(!same(SHOP.name, AT - DAY, 5000));
});

test('a day is read as people and receipts write it', () => {
  const now = new Date(2027, 0, 2, 9, 30).getTime();
  const day = (text: string) => { const at = readDay(text, now); return at === null ? null : new Date(at).toDateString(); };
  const december = new Date(2026, 11, 23).toDateString();
  for (const text of ['23.12', ' 23/12/26 ', '23-12-2026', '2026-12-23']) assert.equal(day(text), december, text);
  assert.equal(readDay('2.1', now), now, 'today is now');
  for (const text of ['', '31.2', '3.1.2027', '23.12.2020', '12', 'אתמול', '2026-13-01']) assert.equal(day(text), null, text);
});
