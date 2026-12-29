// From saved prices, a list and its chosen products to the answer, through the real functions of the database.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { CHAINS, toRow } from '@prismart/prices';
import type { Item, Promo } from '@prismart/prices';
import type { Choice as Product } from '@prismart/match';
import { groups } from '../src/list/groups.ts';
import { addItem, EMPTY, setMatch, setPlace, view } from '../src/list/list.ts';
import type { ListState, Snapshot } from '../src/list/list.ts';
import { hidePlace, NOTHING_SET, putBenefit, setClub, setTrip, settingsOf } from '../src/settings/settings.ts';
import type { Choice } from '../src/settings/settings.ts';
import { answerFor, basketAt, divide, linesOf } from '../src/shop/answer.ts';
import { wantedFor } from '../src/shop/prices.ts';
import type { Prices } from '../src/shop/prices.ts';
import { currentTrip } from '../src/shop/trip.ts';
import { openDatabase } from './database.ts';

const [MILK, OTHER_MILK, RICE, COFFEE, OIL, SHAMPOO, COCOA, TAHINI] =
  ['7290000000015', '7290000000022', '7290000000039', '7290000000046', '7290000000053', '7290000000060', '7290000000077', '7290000000084'] as const;
type Shelf = Record<string, number>;

let on: Awaited<ReturnType<typeof openDatabase>>;
let today = '';

const promo = (id: string, codes: string[], offer: Promo['offer'], rest: Partial<Promo> = {}): Promo =>
  ({ id, description: `מבצע ${id}`, starts: null, ends: '2099-01-01T00:00', clubs: [], minBasket: 0, codes, offer, ...rest });

/** Codes shorter than a barcode are the chain's own, sold by weight. */
async function save(key: string, storeId: string, shelf: Shelf, promos: Promo[] = [], day = today) {
  const items = Object.entries(shelf).map(([code, price]): Item => ({
    code, barcode: code.length > 5 ? code : null, name: `${key} ${code}`, manufacturer: '', quantity: 1, unit: '', weighted: code.length <= 5, price,
  }));
  const branch = { storeId, name: `סניף ${storeId}`, address: 'רחוב לדוגמה 1', city: '' };
  const row = toRow(CHAINS.find((chain) => chain.key === key)!, { branch, items, promos, priceFile: `PriceFull7290000000000-${storeId}-${day}0000.gz`, promoFile: null });
  await on.db.query('select public.save_branch_prices($1, $2, $3)', [row.p_branch, row.p_items, row.p_promos].map((value) => JSON.stringify(value)));
}

const dayBefore = async (days: number) =>
  (await on.db.query<{ day: string }>(`select to_char(now() at time zone 'Asia/Jerusalem' - $1 * interval '1 day', 'YYYYMMDD') as day`, [days])).rows[0]!.day;

before(async () => {
  on = await openDatabase();
  today = await dayBefore(0);
  await save('shufersal', '1', { [MILK]: 6, [OTHER_MILK]: 5.5, [RICE]: 9, [COFFEE]: 30, [OIL]: 40, [SHAMPOO]: 10, '71': 6, '555': 1 }, [
    promo('two', [OTHER_MILK, '7290009999999'], { kind: 'price', qty: 2, total: 10 }),
    promo('club', [COFFEE], { kind: 'price', qty: 1, total: 1 }, { clubs: ['2 - מועדון אשראי של הקמעונאי'] }),
    promo('unsaid', [COFFEE], { kind: 'price', qty: 1, total: 1 }, { clubs: ['?'] }),
    promo('over', [COFFEE], { kind: 'price', qty: 1, total: 1 }, { ends: '2020-01-01T00:00' }),
    promo('later', [COFFEE], { kind: 'price', qty: 1, total: 1 }, { starts: '2098-01-01T00:00' }),
    promo('elsewhere', ['555'], { kind: 'percent', percent: 50 }),
  ]);
  await save('keshet', '2', { [MILK]: 6.2, [RICE]: 8.5, [COFFEE]: 35, [OIL]: 14, [SHAMPOO]: 50, [COCOA]: 5, '9': 8, '71': 0.5 });
  await save('tivtaam', '3', { [MILK]: 0.1, [RICE]: 0.1, [COFFEE]: 0.1 }, [], await dayBefore(4));
});

const exactly = (barcode: string): Product => ({ label: barcode, anyBrand: false, byWeight: false, barcodes: [barcode], chainCodes: {} });

/** Milk of any brand and tomatoes by weight, four single products, one nobody sells, one without a product, and bread from the bakery. */
function shopping(): ListState {
  let state = EMPTY;
  const add = (name: string, quantity: number, category: string, choice?: Product) => {
    state = addItem(state, crypto.randomUUID(), 1000 + state.queue.length, { name, quantity, category });
    if (choice) state = setMatch(state, name, choice, 1000);
  };
  add('חלב', 2, 'dairy', { ...exactly(MILK), anyBrand: true, barcodes: [MILK, OTHER_MILK] });
  add('עגבניות 1.5 קילו', 1, 'produce', { label: 'עגבניות', anyBrand: true, byWeight: true, barcodes: [], chainCodes: { shufersal: ['71'], keshet: ['9'] } });
  add('אורז', 1, 'pantry', exactly(RICE));
  add('קפה', 1, 'pantry', exactly(COFFEE));
  add('שמן', 1, 'pantry', exactly(OIL));
  add('שמפו', 1, 'care', exactly(SHAMPOO));
  add('קקאו', 1, 'pantry', exactly(COCOA));
  add('טחינה', 1, 'pantry', exactly(TAHINI));
  add('סבון', 1, 'care');
  add('לחם', 1, 'bread', exactly(RICE));
  return setPlace(state, 'bread', 'המאפייה', 1000);
}

async function household() {
  const owner = await on.person();
  const home = crypto.randomUUID();
  await on.call(owner, 'create_household', home);
  const list = await on.call<Snapshot>(owner, 'sync_list', home, shopping().queue);
  const id = (name: string) => list.items.find((item) => item.name === name)!.id;
  return { owner, home, list, id, lines: linesOf(list), prices: await on.call<Prices>(owner, 'prices_for', wantedFor(linesOf(list).lines)) };
}

describe('from the list to the answer', () => {
  test('the totals are the ones worked out by hand', async () => {
    const { lines, prices, id } = await household();
    const { best, split, soldNowhere, old, compared, options } = answerFor(lines, prices, settingsOf(NOTHING_SET));

    // Only this one has the cocoa. 12.40 + 12 + 8.50 + 35 + 14 + 50 + 5 = 136.90.
    assert.equal(best!.shop.id, 'keshet:2');
    assert.equal(best!.basket.finalTotal, 136_90);
    assert.deepEqual(best!.basket.missing.map((line) => line.lineId), [id('טחינה')]);

    // The cheaper one: two of the second milk for 10, tomatoes 1.5 × 6 = 9, rice 9, coffee 30, oil 40, shampoo 10.
    const cheaper = basketAt('shufersal:1', lines, prices, settingsOf(NOTHING_SET))!;
    assert.equal(cheaper.basket.finalTotal, 108_00);
    assert.deepEqual(cheaper.priced.find((line) => line.id === id('חלב')),
      { id: id('חלב'), product: `shufersal ${OTHER_MILK}`, byWeight: false, amount: 2, regular: 11_00, price: 10_00, promo: 'מבצע two' });
    assert.equal(cheaper.priced.find((line) => line.id === id('עגבניות 1.5 קילו'))!.price, 9_00);
    assert.deepEqual(cheaper.basket.missing.map((line) => line.lineId).sort(), [id('קקאו'), id('טחינה')].sort());

    // What stays: rice 8.50 + oil 14 + cocoa 5 = 27.50; what moves: milk 10 + tomatoes 9 + coffee 30 + shampoo 10 = 59.
    assert.equal(split!.shop.id, 'shufersal:1');
    assert.deepEqual(split!.split.movedLineIds.sort(), ['חלב', 'עגבניות 1.5 קילו', 'קפה', 'שמפו'].map(id).sort());
    assert.deepEqual([split!.split.main.finalTotal, split!.split.second.finalTotal, split!.split.saving], [27_50, 59_00, 50_40]);

    // The cocoa counts against the one without it: 108 + 5.
    assert.deepEqual(options.map(({ shop, row }) => [shop.id, row.finalTotal, row.comparedTotal]),
      [['shufersal:1', 108_00, 113_00], ['keshet:2', 136_90, 136_90]]);
    assert.deepEqual(soldNowhere, [id('טחינה')]);
    assert.deepEqual(lines.unmatched, [id('סבון')]);
    assert.deepEqual(lines.fixedLines, [{ id: id('לחם'), shop: 'המאפייה' }]);
    assert.deepEqual([old.map(({ id: branch }) => branch), compared], [['tivtaam:3'], 2]);
  });

  test('the settings of the household change it', async () => {
    const { lines, prices, id } = await household();
    const only = hidePlace(NOTHING_SET, { id: 'keshet', name: 'קשת טעמים' }, 1);
    // With the chain's card coffee is 1 and not 30.
    const card = answerFor(lines, prices, settingsOf(setClub(only, 'shufersal-card', true, 1)));
    assert.equal(card.best!.basket.finalTotal, 79_00);

    // 10% off a purchase of 100 or more: 97.20 in one stop.
    const off = settingsOf(putBenefit(only, { id: crypto.randomUUID(), chain: 'shufersal', off: { percent: 10 }, cap: null, min: 100, shownOn: 'receipt' }, 1));
    assert.equal(answerFor(lines, prices, off).best!.basket.finalTotal, 97_20);
    // Without the oil and the rice 59 is left, with no discount, so moving them saves 97.20 - 59 - 22.50 and not 26.50.
    const { split } = divide({ main: 'shufersal:1', second: 'keshet:2' }, [id('שמן'), id('אורז')], lines, prices, off)!;
    assert.deepEqual([split.main.finalTotal, split.second.finalTotal, split.saving], [59_00, 22_50, 15_70]);

    const hidden = answerFor(lines, prices, settingsOf(hidePlace(NOTHING_SET, { id: 'shufersal', name: 'שופרסל' }, 1)));
    assert.deepEqual([hidden.best!.shop.id, hidden.best!.basket.finalTotal, hidden.split], ['keshet:2', 136_90, null]);
  });

  test('an accepted split reaches the other phone and leaves the regular shops alone', async () => {
    const { owner, home, list, id, lines, prices } = await household();
    const { split } = answerFor(lines, prices, settingsOf(NOTHING_SET));
    const trip = { main: 'הראשון', second: 'השני', moved: split!.split.movedLineIds };
    await on.call(owner, 'sync_settings', home, setTrip(NOTHING_SET, trip, Date.now()).queue);

    const guest = await on.person();
    await on.call(guest, 'join_household', (await on.call<{ code: string }>(owner, 'create_invite', home)).code);
    const saved = await on.call<Choice[]>(guest, 'sync_settings', home, []);
    const theirs = await on.call<Snapshot>(guest, 'sync_list', home, []);
    assert.deepEqual(theirs.places, list.places);
    const shown = groups(theirs, currentTrip(settingsOf({ saved, queue: [] }).trip, theirs));
    assert.deepEqual(shown.map(({ place, branch, items }) => [branch ?? place, items.length]), [['הראשון', 5], ['השני', 4], ['המאפייה', 1]]);
    assert.deepEqual(shown[1]!.items.map((item) => item.id).sort(), ['חלב', 'עגבניות 1.5 קילו', 'קפה', 'שמפו'].map(id).sort());

    const undone = await on.call<Choice[]>(guest, 'sync_settings', home, setTrip({ saved, queue: [] }, null, Date.now()).queue);
    assert.equal(settingsOf({ saved: undone, queue: [] }).trip, null);
  });
});

describe('prices_for', () => {
  const ask = (user: string | null, wanted: unknown) => on.call<Prices>(user, 'prices_for', wanted);

  test('sends only what was asked about, and names an old branch without its prices', async () => {
    const { branches, products, promos, clubPromos } = await ask(await on.person(), { barcodes: [OTHER_MILK, COFFEE, '000'], codes: { shufersal: ['71'], nobody: ['1'] } });
    assert.deepEqual(products.map(({ code, barcode, weighted }) => [code, barcode, weighted]), [['71', null, true], [OTHER_MILK, OTHER_MILK, false], [COFFEE, COFFEE, false]].sort((a, b) => (a[0]! < b[0]! ? -1 : 1)));
    const prices = Object.fromEntries(branches.map((branch) => [branch.id, Object.fromEntries(products.map(({ code }, i) => [code, branch.prices[i]]))]));
    assert.deepEqual(prices['shufersal:1'], { 71: 6, [OTHER_MILK]: 5.5, [COFFEE]: 30 });
    assert.deepEqual(prices['keshet:2'], { 71: null, [OTHER_MILK]: null, [COFFEE]: 35 }, 'another chain has the code 71 too, for something else');
    const old = branches.find(({ id }) => id === 'tivtaam:3')!;
    assert.deepEqual([old.fresh, old.prices], [false, []]);
    // Only the promotion that holds today and is for everyone, and of its products only the listed one.
    assert.deepEqual(promos.map(({ id, branches: where, products: covered }) => [id, where, covered.map((i) => products[i]!.code)]), [['two', ['shufersal:1'], [OTHER_MILK]]]);
    // Apart from them, so that nobody takes it for everyone's.
    assert.deepEqual(clubPromos!.map(({ id, clubs, branches: where }) => [id, clubs, where]), [['club', ['2 - מועדון אשראי של הקמעונאי'], ['shufersal:1']]]);
  });

  test('prices are as old as the file they came from, or as the last reading when its name has no date', async () => {
    const asOf = async () => (await ask(await on.person(), { barcodes: [], codes: {} })).branches.find(({ id }) => id === 'politzer:5')!;
    await save('politzer', '5', { [MILK]: 1 }, [], await dayBefore(1));
    const { fresh, asOf: at } = await asOf();
    assert.deepEqual([fresh, at.replace(/\D/g, '')], [true, `${await dayBefore(1)}0000`]);
    for (const name of ['prices.gz', 'PriceFull1-5-209913990000.gz']) {
      await on.db.query(`update public.branches set price_file = $1, updated_at = now() where id = 'politzer:5'`, [name]);
      assert.equal((await asOf()).fresh, true, name);
      await on.db.query(`update public.branches set updated_at = now() - interval '49 hours' where id = 'politzer:5'`);
      assert.equal((await asOf()).fresh, false, name);
    }
    await on.db.query(`delete from public.branches where id = 'politzer:5'`);
  });

  test('is for people who signed in, only reads, and refuses nonsense', async () => {
    const user = await on.person();
    await assert.rejects(ask(null, { barcodes: [], codes: {} }), /permission denied/);
    for (const wrong of [null, 7, [], {}, { barcodes: [] }, { barcodes: 'x', codes: {} }, { barcodes: [], codes: [] }, { barcodes: [], codes: { a: 'x' } }, { barcodes: ['1'.repeat(200_001)], codes: {} }]) {
      await assert.rejects(ask(user, wrong), /bad_request/, JSON.stringify(wrong)?.slice(0, 60));
    }
    const { rows } = await on.db.query(`select provolatile, prosecdef from pg_proc where proname = 'prices_for'`);
    assert.deepEqual(rows, [{ provolatile: 's', prosecdef: false }]);
    assert.deepEqual((await ask(user, { barcodes: [`') or true --`], codes: { [`'`]: [`"`] } })).products, []);
  });
});
