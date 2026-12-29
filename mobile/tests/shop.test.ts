import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groups } from '../src/list/groups.ts';
import { addItem, buy, EMPTY, removeItems, setPlace, unbuy, view } from '../src/list/list.ts';
import { hidePlace, NOTHING_SET, setClub, settingsOf } from '../src/settings/settings.ts';
import { answerFor } from '../src/shop/answer.ts';
import { clubsIn } from '../src/shop/clubs.ts';
import { toOffers, wantedFor } from '../src/shop/prices.ts';
import type { Prices } from '../src/shop/prices.ts';
import { about, age, inShop, products, shopName } from '../src/shop/text.ts';
import { currentTrip } from '../src/shop/trip.ts';

const shop = (id: string, prices: (number | null)[], rest = {}) => ({
  id, chain: id.split(':')[0]!, chainName: 'רשת', name: id, address: '', asOf: '2026-06-15T06:00', fresh: true, prices, ...rest,
});
const PRICES: Prices = {
  now: '2026-06-15T10:00',
  branches: [shop('a:1', [10, null, 4]), shop('a:2', [12, 5, null]), shop('b:1', [], { fresh: false, asOf: '2026-06-01T06:00' })],
  products: [
    { code: '71', barcode: '71', name: 'חלב', weighted: false }, { code: '8', barcode: null, name: 'גזר', weighted: true },
    { code: '72', barcode: '72', name: 'מלח', weighted: false },
  ],
  promos: [{ id: 'p', description: 'מבצע', starts: null, ends: '2026-07-01T00:00', minBasket: 0, offer: { kind: 'percent', percent: 10 }, branches: ['a:2'], products: [0] }],
};
const lines = [{ id: 'milk', quantity: 1, barcodes: ['71'] }, { id: 'salt', quantity: 2, barcodes: ['72'] }];
const list = { lines, fixedLines: [], unmatched: [], weightAssumed: [], estimated: [] };

test('the same list is the same question, whatever its order', () => {
  const own = { id: 'x', quantity: 1, barcodes: ['5', '3'], chainCodes: { b: ['2'], a: ['9', '1'] } };
  const asked = wantedFor([...lines, own, { ...own, chainCodes: { a: ['1'] } }]);
  assert.deepEqual(asked, { barcodes: ['3', '5', '71', '72'], codes: { a: ['1', '9'], b: ['2'] } });
  assert.equal(JSON.stringify(wantedFor([own, ...lines])), JSON.stringify(asked));
});

test('a club promotion counts only for who has the club, and only when the club is one we know', () => {
  const [promo] = PRICES.promos;
  const card = '2 - מועדון אשראי של הקמעונאי';
  const prices: Prices = {
    ...PRICES, branches: [shop('shufersal:1', [10, null, null])], promos: [],
    clubPromos: [
      { ...promo!, id: 'card', description: 'למחזיקי הכרטיס', branches: ['shufersal:1'], offer: { kind: 'price', qty: 1, total: 6 }, clubs: [card] },
      { ...promo!, id: 'workers', branches: ['shufersal:1'], offer: { kind: 'price', qty: 1, total: 1 }, clubs: ['1 - מועדון עובדים'] },
    ],
  };
  const best = (state = NOTHING_SET) => answerFor({ ...list, lines: [lines[0]!] }, prices, settingsOf(state)).best!;
  assert.equal(best().basket.finalTotal, 1000);
  const member = best(setClub(NOTHING_SET, 'shufersal-card', true, 1));
  assert.deepEqual([member.basket.finalTotal, member.priced[0]!.promo], [600, 'למחזיקי הכרטיס']);
  assert.equal(best(setClub(setClub(NOTHING_SET, 'shufersal-card', true, 1), 'shufersal-card', false, 2)).basket.finalTotal, 1000);
});

test('a promotion for either of two clubs is read as both, and a longer list of conditions as none', () => {
  assert.deepEqual(clubsIn('carrefour', ['(2=מועדון קרפור אשראי|2=מועדון אפליקציה)']), ['carrefour-card', 'carrefour-app']);
  assert.deepEqual(clubsIn('carrefour', ['2=מועדון קרפור אשראי']), ['carrefour-card']);
  assert.deepEqual(clubsIn('superpharm', ['2=לייף סטייל']), ['superpharm-lifestyle']);
  assert.deepEqual(clubsIn('shufersal', ['2=מועדון קרפור אשראי']), []);
  assert.deepEqual(clubsIn('shufersal', ['1 - מועדון לקוחות & 2 - מועדון אשראי של הקמעונאי']), []);
});

test('each branch gets its own prices and promotions, and an old one gets nothing', () => {
  const offers = toOffers(PRICES, () => true);
  assert.deepEqual(offers.map(({ id, items, promos }) => [id, items.map(({ code, price }) => [code, price]), promos.map(({ id: p, codes }) => [p, codes])]), [
    ['a:1', [['71', 10], ['72', 4]], []], ['a:2', [['71', 12], ['8', 5]], [['p', ['71']]]],
  ]);
  assert.deepEqual(toOffers(PRICES, ({ id }) => id === 'a:2').map(({ id }) => id), ['a:2']);
});

test('says what is missing, what is old, and leaves out the hidden', () => {
  const settings = settingsOf(NOTHING_SET);
  const answer = answerFor(list, PRICES, settings);
  assert.equal(answer.best!.shop.id, 'a:1');
  assert.equal(answer.best!.basket.finalTotal, 1800);
  assert.deepEqual(answer.old.map(({ id }) => id), ['b:1']);
  assert.equal(answer.compared, 2);

  const without = (id: string) => answerFor(list, PRICES, settingsOf(hidePlace(NOTHING_SET, { id, name: 'x' }, 1)));
  const second = without('a:1');
  assert.deepEqual([second.best!.shop.id, second.best!.basket.finalTotal, second.soldNowhere], ['a:2', 1080, ['salt']]);
  assert.deepEqual(second.best!.priced, [{ id: 'milk', product: 'חלב', byWeight: false, amount: 1, regular: 1200, price: 1080, promo: 'מבצע' }]);
  assert.deepEqual([without('a').best, without('a').compared, without('a').old.length], [null, 0, 1]);
  assert.deepEqual(without('b').old, [], 'nobody needs to hear about a place they never go to');
});

test('an empty list, and products nobody sells, give no branch', () => {
  assert.equal(answerFor({ ...list, lines: [] }, PRICES, settingsOf(NOTHING_SET)).best, null);
  const none = answerFor({ ...list, lines: [{ id: 'x', quantity: 1, barcodes: ['99'] }] }, PRICES, settingsOf(NOTHING_SET));
  assert.deepEqual([none.best, none.soldNowhere, none.options], [null, ['x'], []]);
});

test('a split divides only the supermarket, and is over when its second stop is done', () => {
  let state = EMPTY;
  for (const [id, category] of [['oil', 'pantry'], ['milk', 'dairy'], ['beef', 'meat']] as const) state = addItem(state, id, 1, { name: id, quantity: 1, category });
  state = setPlace(state, 'meat', 'הקצב', 1);
  const accepted = { main: 'ראשון', second: 'שני', moved: ['oil', 'beef'] };
  const shown = () => groups(view(state), currentTrip(accepted, view(state))).map(({ place, branch, items }) => [branch ?? place, items.map(({ id }) => id)]);
  assert.deepEqual(shown(), [['ראשון', ['milk']], ['שני', ['oil']], ['הקצב', ['beef']]], 'a regular shop stays as it was');
  state = addItem(state, 'new', 2, { name: 'new', quantity: 1, category: 'dairy' });
  assert.deepEqual(shown()[0], ['ראשון', ['milk', 'new']]);

  const before = state;
  const oil = view(state).items.find(({ id }) => id === 'oil')!;
  state = buy(state, oil, 5);
  assert.deepEqual(shown(), [[null, ['milk', 'new']], ['הקצב', ['beef']]]);
  state = unbuy(state, view(state).items.find(({ id }) => id === 'oil')!, 6, 'other');
  assert.deepEqual(shown()[1], ['שני', ['oil']], 'a mistaken tick brings it back');
  state = removeItems(before, [oil], 5);
  assert.deepEqual(shown()[0], [null, ['milk', 'new']]);
  assert.deepEqual(groups(view(before)).length, 2);
});

test('the words', () => {
  assert.deepEqual([1, 2, 6, 10, 11].map(products), ['מוצר אחד', 'שני מוצרים', 'שישה מוצרים', 'עשרה מוצרים', '11 מוצרים']);
  assert.equal(about(123_449), '1,234\u00a0₪');
  assert.equal(shopName({ chainName: 'קשת טעמים', name: 'המרכז' }), 'קשת טעמים המרכז');
  assert.equal(shopName({ chainName: 'קשת טעמים', name: ' קשת-טעמים  המרכז ' }), 'קשת-טעמים המרכז');
  assert.equal(shopName({ chainName: 'קשת טעמים', name: '' }), 'קשת טעמים');
  assert.equal(inShop('קשת'), 'בקשת');
  assert.equal(inShop('BE'), 'ב־BE');
  assert.deepEqual(['2026-03-01T06:05', '2026-02-28T23:59', '2026-02-27T12:00', '2026-02-20T12:00'].map((at) => age(at, '2026-03-01T10:00')),
    ['מהיום בשעה 06:05', 'מאתמול בשעה 23:59', 'מלפני יומיים', 'מלפני 9 ימים']);
});
