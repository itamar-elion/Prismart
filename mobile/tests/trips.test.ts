import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { addItem, buy, EMPTY, setPlace, view } from '../src/list/list.ts';
import type { Item, ListState } from '../src/list/list.ts';
import type { ListStore } from '../src/list/store.ts';
import { NOTHING_SET } from '../src/settings/settings.ts';
import type { SettingsStore } from '../src/settings/useSettings.ts';
import { ticksInTrip } from '../src/trips/atHome.ts';
import { aisleOrder, aisles, recentShops, toBuy } from '../src/trips/shopping.ts';
import {
  carryTrips, closeForgotten, deleteTrip, finishedTrips, finishTrip, FORGOTTEN_MS, goTo, NO_TRIPS, openTrip, putLine, removeLine,
  needsPrices, reopenTrip, setEstimate, setPaidTotal, tripById, tripsModel,
} from '../src/trips/trips.ts';
import type { TripsStore } from '../src/trips/useTrips.ts';
import type { Estimate, Trip, TripLine, TripShop, TripsState } from '../src/trips/trips.ts';

const SHOP: TripShop = { id: 'shufersal:1', chain: 'shufersal', name: 'שופרסל' };
const START = Date.now() - 60_000;
const line = (id: string, tickedAt: number, category = 'pantry'): TripLine =>
  ({ id, name: id, quantity: 1, category, tickedAt, code: null, price: null, priceFrom: 'estimate', expected: null, printed: null, gap: null });
const started = (...lines: TripLine[]) => lines.reduce((state, one) => putLine(state, 'a', one, one.tickedAt), goTo(NO_TRIPS, 'a', SHOP, START));
const estimate = (total: number, prices: Record<string, number>): Estimate => ({
  total,
  lines: new Map(Object.entries(prices).map(([id, price]) =>
    [id, { code: `7${id}`, product: id, byWeight: false, amount: 1, unit: price, regular: price, price, promo: null }])),
});

test('a tick on the list counts in the trip that is going on, unless it is bought elsewhere', () => {
  let list = addItem(addItem(EMPTY, 'rice', START, { name: 'אורז', quantity: 2, category: 'pantry' }), 'bread', START, { name: 'לחם', quantity: 1, category: 'bread' });
  list = setPlace(list, 'bread', 'המאפייה', START);
  let state = goTo(NO_TRIPS, 'a', SHOP, START);
  const trips = { get: () => ({ state }), change: (edit: (now: TripsState) => TripsState) => { state = edit(state); } } as unknown as TripsStore;
  const tick = ticksInTrip({ get: () => ({ state: list }) } as unknown as ListStore, trips, { get: () => ({ state: NOTHING_SET }) } as unknown as SettingsStore);
  const [rice, bread] = ['rice', 'bread'].map((id) => view(list).items.find((item) => item.id === id)!) as [Item, Item];
  tick(rice, START + 1);
  tick(bread, START + 2);
  assert.deepEqual(openTrip(state)!.lines.map(({ id, quantity }) => [id, quantity]), [['rice', 2]]);
  tick(rice, null);
  assert.deepEqual(openTrip(state)!.lines, []);
  state = finishTrip(state, 'a', START + 3);
  const ended = state;
  tick(rice, START + 4);
  assert.equal(state, ended);
});

describe('a trip', () => {
  test('is priced later when it ended without prices, or when something was added to it', () => {
    const end = START + 10;
    const needs = (state: TripsState, now = end) => needsPrices(finishedTrips(state)[0]!, now);
    const bare = finishTrip(started(line('x', START + 1), line('y', START + 2)), 'a', end);
    assert.ok(needs(bare));
    assert.ok(!needs(bare, end + 4 * 24 * 60 * 60 * 1000), 'the prices are of another day by now');
    const priced = setEstimate(bare, 'a', estimate(500, { x: 500 }), end);
    assert.ok(!needs(priced), 'y has no price here, and asking again would not help');
    assert.ok(needs(putLine(priced, 'a', line('late', end + 5), end + 5)));
    assert.ok(!needs(finishTrip(putLine(goTo(NO_TRIPS, 'b', { id: null, chain: null, name: 'המכולת' }, START), 'b', line('x', START), START), 'b', end)));
  });

  test('is open until it ends, and holds its lines in the order they were ticked', () => {
    const state = removeLine(started(line('x', START + 3), line('y', START + 1), line('z', START + 2)), 'a', 'z', START + 4);
    assert.deepEqual(openTrip(state)!.lines.map(({ id }) => id), ['y', 'x']);
    assert.deepEqual(finishedTrips(state), []);
    const done = finishTrip(state, 'a', START + 10);
    assert.equal(openTrip(done), null);
    assert.equal(finishedTrips(done)[0]!.finishedAt, START + 10);
    assert.equal(openTrip(reopenTrip(done, 'a', START + 11))!.id, 'a');
    assert.deepEqual(finishedTrips(deleteTrip(done, 'a', START + 11)), []);
  });

  test('choosing a shop during a trip moves it, with what was ticked', () => {
    const state = goTo(started(line('x', START + 1)), 'b', { id: null, chain: null, name: '  המאפייה ' }, START + 5);
    assert.deepEqual([openTrip(state)!.id, openTrip(state)!.shop.name, openTrip(state)!.lines.length, openTrip(state)!.startedAt], ['a', 'המאפייה', 1, START]);
    assert.equal(goTo(NO_TRIPS, 'c', { ...SHOP, name: ' ' }, 1), NO_TRIPS);
  });

  test('an unknown price stays unknown, and the same estimate changes nothing', () => {
    const state = started(line('x', START + 1), line('y', START + 2));
    const priced = setEstimate(state, 'a', estimate(500, { x: 500 }), START + 5);
    const trip = tripById(priced, 'a')!;
    assert.deepEqual([trip.total, trip.totalFrom, trip.lines.map(({ price, code }) => [price, code])], [500, 'estimate', [[500, '7x'], [null, null]]]);
    assert.equal(setEstimate(priced, 'a', estimate(500, { x: 500 }), START + 6), priced);
    const none = setEstimate(priced, 'a', estimate(0, {}), START + 6);
    assert.deepEqual([tripById(none, 'a')!.total, tripById(none, 'a')!.lines[0]!.price], [null, null]);
  });

  test('an estimate never replaces what was paid', () => {
    let state = setPaidTotal(started(line('x', START + 1)), 'a', 1234, START + 2);
    state = putLine(state, 'a', { ...line('x', START + 1), price: 700, priceFrom: 'receipt' }, START + 3);
    state = setEstimate(state, 'a', estimate(500, { x: 500 }), START + 4);
    assert.deepEqual([tripById(state, 'a')!.total, tripById(state, 'a')!.totalFrom, tripById(state, 'a')!.lines[0]!.price], [1234, 'receipt', 700]);
  });

  test('one that was forgotten ends when its last item was ticked', () => {
    const state = started(line('x', START + 1000));
    assert.equal(closeForgotten(state, START + 1000 + FORGOTTEN_MS - 1), state);
    assert.equal(finishedTrips(closeForgotten(state, START + 1000 + FORGOTTEN_MS))[0]!.finishedAt, START + 1000);
    const empty = closeForgotten(started(), START + FORGOTTEN_MS);
    assert.deepEqual([openTrip(empty), finishedTrips(empty)], [null, []]);
  });
});

describe('the store', () => {
  test('without a server the changes become the trips, and move to a household later', () => {
    const local = tripsModel.keepHere(finishTrip(removeLine(started(line('x', START + 1), line('y', START + 2)), 'a', 'y', START + 3), 'a', START + 5));
    assert.equal(local.queue.length, 0);
    const again = tripsModel.restore(JSON.stringify(local));
    assert.deepEqual(finishedTrips(again), finishedTrips(local));
    assert.deepEqual(finishedTrips(carryTrips(local)), finishedTrips(local));
    assert.equal(tripsModel.restore('{'), NO_TRIPS);
  });

  test('an answer brings only what changed, and what was not sent yet stays', () => {
    const known: TripsState = { ...tripsModel.keepHere(started()), version: 4 };
    const waiting = putLine(putLine(known, 'a', line('x', START + 1), START + 1), 'a', line('y', START + 2), START + 2);
    assert.deepEqual(tripsModel.toSend(waiting)[0], { kind: 'since', version: 4 });
    const next = tripsModel.confirm(waiting, 2, { version: 9, trips: [] });
    assert.deepEqual([next.version, next.queue.length, next.trips.length], [9, 1, 1]);
    const gone = tripsModel.confirm(next, 2, { version: 10, trips: [{ ...next.trips[0]!, deleted: true }] });
    assert.deepEqual([gone.trips, gone.queue], [[], []]);
  });

  test('old trips lose the details, and very old ones go', () => {
    const DAY = 86_400_000;
    const at = (days: number, id: string) => {
      const time = Date.now() - days * DAY;
      const state = putLine(goTo(NO_TRIPS, id, SHOP, time), id, line('x', time + 1), time + 1);
      return finishTrip(setEstimate(state, id, estimate(500, { x: 500 }), time + 2), id, time + 3);
    };
    const state = tripsModel.keepHere({ ...NO_TRIPS, queue: [...at(1, 'new').queue, ...at(60, 'old').queue, ...at(500, 'gone').queue] });
    assert.deepEqual(finishedTrips(state).map(({ id, lines }) => [id, lines[0]!.price, lines[0]!.expected !== null]), [['new', 500, true], ['old', 500, false]]);
  });
});

describe('in the shop', () => {
  const add = (state: ListState, id: string, category: string, at: number) => addItem(state, id, at, { name: id, quantity: 1, category });
  const list = () => {
    let state = add(add(add(add(EMPTY, 'חלב', 'dairy', 1), 'לחם', 'bread', 2), 'אורז', 'pantry', 3), 'גבינה', 'dairy', 4);
    state = setPlace(state, 'bread', 'המאפייה', 5);
    return state;
  };
  const ids = (items: Item[]) => items.map(({ id }) => id);

  test('shows what is bought there, and keeps the rest aside', () => {
    const shown = view(list());
    assert.deepEqual(ids(toBuy(shown, null, SHOP).here), ['חלב', 'גבינה', 'אורז']);
    assert.deepEqual(ids(toBuy(shown, null, SHOP).elsewhere), ['לחם']);
    assert.deepEqual(ids(toBuy(shown, null, { id: null, chain: null, name: 'המאפייה' }).here), ['לחם']);
    // A shop nobody named is a supermarket.
    assert.deepEqual(ids(toBuy(shown, null, { id: null, chain: null, name: 'מכולת' }).here), ['חלב', 'גבינה', 'אורז']);
  });

  test('follows an accepted split at its two stops, and nowhere else', () => {
    const shown = view(list());
    const split = { main: 'שופרסל', second: 'קשת', moved: ['אורז'] };
    assert.deepEqual(ids(toBuy(shown, split, SHOP).here), ['חלב', 'גבינה']);
    assert.deepEqual(ids(toBuy(shown, split, { ...SHOP, id: 'keshet:2', name: 'קשת' }).here), ['אורז']);
    assert.deepEqual(ids(toBuy(shown, split, { ...SHOP, id: 'x:3', name: 'אחר' }).here), ['חלב', 'גבינה', 'אורז']);
  });

  test('a ticked row stays where it was', () => {
    const state = list();
    const milk = view(state).items.find(({ id }) => id === 'חלב')!;
    const created = new Map(view(state).items.map((item) => [item.id, item.created]));
    const shown = aisles(toBuy(view(buy(state, milk, 100)), null, SHOP).here, [line('חלב', 100, 'dairy')], ['pantry', 'dairy'], created);
    assert.deepEqual(shown.map(({ category, rows }) => [category, rows.map(({ id, ticked }) => [id, ticked !== null])]),
      [['pantry', [['אורז', false]]], ['dairy', [['חלב', true], ['גבינה', false]]]]);
  });

  const walked = (id: string, categories: string[], shop = SHOP): Trip => ({
    id, shop, startedAt: 0, finishedAt: 100, total: null, totalFrom: 'estimate', lines: categories.map((key, i) => line(`${id}${i}`, i, key)),
  });

  test('the order of the aisles is learned from past trips to the same shop', () => {
    const usual = aisleOrder([], SHOP);
    assert.deepEqual(usual.slice(0, 3), ['produce', 'meat', 'bread']);
    const order = aisleOrder([walked('a', ['cleaning', 'dairy', 'dairy', 'produce'])], SHOP);
    assert.ok(order.indexOf('cleaning') < order.indexOf('dairy') && order.indexOf('dairy') < order.indexOf('produce'));
    assert.deepEqual([...order].sort(), [...usual].sort(), 'every category is there once');
    assert.equal(order[order.indexOf('cleaning') + 1], 'care', 'what was not bought yet follows its usual neighbour');
    assert.deepEqual(aisleOrder([walked('b', ['cleaning', 'dairy', 'produce'], { ...SHOP, id: 'other:1' })], SHOP), usual);
    assert.deepEqual(aisleOrder([walked('c', ['cleaning', 'produce'])], SHOP), usual, 'two categories say too little');
  });

  test('something remembered at the end does not move its whole aisle', () => {
    const order = aisleOrder([walked('a', ['produce', 'produce', 'dairy', 'cleaning', 'produce'])], SHOP);
    assert.ok(order.indexOf('produce') < order.indexOf('dairy'));
  });

  test('each recent shop is offered once', () => {
    assert.deepEqual(recentShops([walked('a', []), walked('b', [], { ...SHOP, id: 'k:1', name: 'ק' }), walked('c', [])], 5).map(({ name }) => name), ['שופרסל', 'ק']);
  });
});
