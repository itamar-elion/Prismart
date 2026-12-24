import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY, setPlace, view } from '../src/list/list.ts';
import { sources } from '../src/list/places.ts';
import { openStore } from '../src/list/store.ts';
import { benefitOf, draftOf } from '../src/settings/benefits.ts';
import {
  carrySettings, choose, forBasket, hidePlace, isAway, NOTHING_SET, putBenefit, removeBenefit, setClub, settingsModel, settingsOf, showPlace,
} from '../src/settings/settings.ts';
import type { Choice, OwnBenefit, SettingsState } from '../src/settings/settings.ts';

const card: OwnBenefit = { id: 'a', chain: 'shufersal', off: { percent: 7 }, cap: null, min: null, shownOn: 'card' };

test('whoever never opened the settings gets the defaults', () => {
  assert.deepEqual(settingsOf(NOTHING_SET), { kosher: 'any', secondStop: true, leastSaving: 20, area: '', budget: 0, benefits: [], away: [], clubs: [], trip: null });
  assert.deepEqual(forBasket(settingsOf(NOTHING_SET)), { household: { clubs: [], benefits: [] }, threshold: 20 });
});

test('a choice shows at once, survives a restart, and choosing the same again changes nothing', () => {
  const state = choose(choose(NOTHING_SET, 'kosher', 'mehadrin', 5), 'area', '  המרכז ', 5);
  assert.equal(settingsOf(state).kosher, 'mehadrin');
  assert.equal(settingsOf(state).area, 'המרכז');
  assert.deepEqual(settingsModel.restore(JSON.stringify(state)), state);
  assert.equal(choose(state, 'kosher', 'mehadrin', 9), state);
  for (const saved of [null, '', '{}', 'null', '[]']) assert.equal(settingsModel.restore(saved), NOTHING_SET);
});

test('for each choice the latest wins, and the others stay', () => {
  const mine = choose(NOTHING_SET, 'kosher', 'kosher', 100);
  const theirs: Choice[] = [{ key: 'kosher', value: 'mehadrin', at: 200 }, { key: 'leastSaving', value: 50, at: 50 }];
  const both = settingsOf({ ...mine, saved: theirs });
  assert.equal(both.kosher, 'mehadrin');
  assert.equal(both.leastSaving, 50);
  // A new choice beats what is known even when this clock runs behind.
  assert.equal(settingsOf(choose({ ...mine, saved: theirs }, 'kosher', 'any', 1)).kosher, 'any');
});

test('a value this version cannot read counts as not chosen', () => {
  const saved = [{ key: 'kosher', value: 'other', at: 1 }, { key: 'leastSaving', value: null, at: 1 },
    { key: 'benefit:x', value: { chain: 'a' }, at: 1 }, { key: 'new', value: 1, at: 1 }];
  assert.deepEqual(settingsOf({ saved, queue: [] }), settingsOf(NOTHING_SET));
});

test('the settings become what packages/basket needs', () => {
  let state = putBenefit(NOTHING_SET, card, 1);
  state = putBenefit(state, { id: 'b', chain: 'tivtaam', off: { amount: 15 }, cap: 60, min: 200, shownOn: 'receipt' }, 1);
  state = choose(state, 'leastSaving', 35, 1);
  state = setClub(setClub(state, 'carrefour-app', true, 1), 'shufersal-card', true, 1);
  state = setClub(state, 'a-later-version', true, 1);
  assert.deepEqual(forBasket(settingsOf(state)), {
    household: {
      clubs: [{ chain: 'shufersal', club: 'shufersal-card' }, { chain: 'carrefour', club: 'carrefour-app' }],
      benefits: [
        { id: 'a', chain: 'shufersal', off: { percent: 7 }, shownOn: 'card' },
        { id: 'b', chain: 'tivtaam', off: { amount: 15 }, shownOn: 'receipt', monthlyCap: { amount: 60, used: 0 }, minPurchase: 200 },
      ],
    },
    threshold: 35,
  });
  const never = forBasket(settingsOf(choose(state, 'secondStop', false, 2))).threshold;
  assert.ok(JSON.parse(JSON.stringify(never)) > 100_000, 'stays a number on its way to the server');
});

test('a benefit can be changed and removed, and an older change does not bring it back', () => {
  let state = settingsModel.keepHere(putBenefit(NOTHING_SET, card, 10));
  state = putBenefit(state, { ...card, off: { percent: 5 } }, 11);
  assert.deepEqual(settingsOf(state).benefits, [{ ...card, off: { percent: 5 } }]);
  state = settingsModel.keepHere(removeBenefit(state, 'a', 12));
  assert.deepEqual(settingsOf(state).benefits, []);
  assert.deepEqual(settingsOf({ ...state, queue: [{ key: 'benefit:a', value: card, at: 9 }] }).benefits, []);
});

test('a benefit is complete only with a chain and a number that makes sense', () => {
  const draft = { ...draftOf(), chain: 'keshet' };
  for (const off of ['', '0', '.', '101', 'x', '-3', '1.2.3']) assert.equal(benefitOf({ ...draft, off }, 'a'), null, off);
  assert.equal(benefitOf({ ...draft, chain: null, off: '7' }, 'a'), null);
  assert.equal(benefitOf({ ...draft, off: '7', cap: '0' }, 'a'), null);
  assert.equal(benefitOf({ ...draft, off: '7', min: 'x' }, 'a'), null);
  const made = benefitOf({ ...draft, off: '7,5', cap: ' 100 ', min: '250' }, 'a')!;
  assert.deepEqual(made, { id: 'a', chain: 'keshet', off: { percent: 7.5 }, cap: 100, min: 250, shownOn: 'receipt' });
  assert.deepEqual(benefitOf(draftOf(made), 'a'), made);
});

test('a hidden chain hides all its branches, a hidden branch only itself, and each can come back', () => {
  const [one, two] = [{ id: 'keshet:1', chain: 'keshet' }, { id: 'keshet:12', chain: 'keshet' }];
  let state = hidePlace(NOTHING_SET, { id: 'keshet:1', name: ' קשת טעמים, הסניף הרחוק ' }, 1);
  const hidden = () => [one, two].map((shop) => isAway(settingsOf(state).away, shop));
  assert.deepEqual(settingsOf(state).away, [{ id: 'keshet:1', name: 'קשת טעמים, הסניף הרחוק' }]);
  assert.deepEqual(hidden(), [true, false]);
  state = hidePlace(state, { id: 'keshet', name: 'קשת טעמים' }, 2);
  assert.deepEqual(hidden(), [true, true]);
  state = showPlace(state, 'keshet', 3);
  assert.deepEqual(hidden(), [true, false]);
  assert.deepEqual(settingsOf(showPlace(state, 'keshet:1', 3)).away, []);
});

test('settings kept on one phone move into a household with their times', () => {
  let local = putBenefit(choose(NOTHING_SET, 'kosher', 'kosher', 7), card, 8);
  local = settingsModel.keepHere(removeBenefit(putBenefit(local, { ...card, id: 'b' }, 8), 'b', 9));
  const moved = carrySettings(local);
  assert.deepEqual(settingsOf(moved), settingsOf(local));
  assert.deepEqual(moved.queue.map(({ key, at }) => [key, at]), [['kosher', 7], ['benefit:a', 8]]);
});

test('settings go through the same store as the list: kept without reception, sent when it returns', async () => {
  let up = false;
  let server: Choice[] = [];
  let disk = '';
  const store = openStore<SettingsState, Choice, Choice[]>(settingsModel, {
    load: async () => null, save: async (text) => { disk = text; }, retryMs: 5,
    send: async (changes) => {
      if (!up) throw new Error('no reception');
      server = settingsModel.keepHere({ saved: server, queue: changes }).saved;
      return server;
    },
  });
  await store.ready;
  store.change((now) => choose(now, 'secondStop', false, 1));
  assert.equal(settingsOf(store.get().state).secondStop, false);
  await store.saved();
  assert.equal(settingsOf(settingsModel.restore(disk)).secondStop, false);
  up = true;
  for (let i = 0; i < 100 && store.get().state.queue.length; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(server, [{ key: 'secondStop', value: false, at: 1 }]);
  store.close();
});

test('categories are found by their name, their shop, or a product', () => {
  const { places } = view(setPlace(EMPTY, 'meat', 'הקצב', 1));
  const found = (query: string) => sources(places, query).map(({ key }) => key);
  assert.equal(found('').length, 14);
  assert.deepEqual(found(' הקצב '), ['meat']);
  assert.deepEqual(found('חלב'), ['dairy']);
  assert.deepEqual(found('עגבניות'), ['produce']);
  assert.equal(found('סופר').length, 13);
  assert.deepEqual(found('קקקק'), []);
});
