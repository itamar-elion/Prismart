import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { addPaidTrip, deleteTrip, finishedTrips, finishTrip, goTo, NO_TRIPS, openTrip, putLine, removeLine, setEstimate, setPaidTotal, tripsModel } from '../src/trips/trips.ts';
import type { Answer, Change, TripLine, TripShop, TripsState } from '../src/trips/trips.ts';
import { openDatabase } from './database.ts';

let on: Awaited<ReturnType<typeof openDatabase>>;
before(async () => { on = await openDatabase(); });

const SHOP: TripShop = { id: 'shufersal:1', chain: 'shufersal', name: 'שופרסל' };
const line = (name: string, tickedAt: number): TripLine =>
  ({ id: crypto.randomUUID(), name, quantity: 1, category: 'pantry', tickedAt, code: null, price: null, priceFrom: 'estimate', expected: null, printed: null, gap: null });

async function household() {
  const owner = await on.person();
  const home = crypto.randomUUID();
  await on.call(owner, 'create_household', home);
  return { owner, home };
}
const send = (user: string | null, home: string, changes: unknown) => on.call<Answer>(user, 'sync_trips', home, changes);
/** One round of a phone's store. */
async function sync(user: string, home: string, state: TripsState) {
  const changes = tripsModel.toSend(state);
  return tripsModel.confirm(state, changes.length, await send(user, home, changes));
}

test('the server keeps exactly what the phone showed', async () => {
  const { owner, home } = await household();
  const at = Date.now() - 10_000;
  const [rice, milk, gone] = [line('אורז', at + 1), line('חלב', at + 2), line('טעות', at + 3)];
  let state = goTo(NO_TRIPS, crypto.randomUUID(), SHOP, at);
  const { id } = openTrip(state)!;
  for (const one of [rice, milk, gone]) state = putLine(state, id, one, one.tickedAt);
  state = removeLine(state, id, gone.id, at + 4);
  state = finishTrip(state, id, at + 5);
  const expected = { product: 'אורז בסמטי', byWeight: false, amount: 1, unit: 900, regular: 900, price: 800, promo: { id: '5', text: 'מבצע' } };
  const estimate = { total: 800, lines: new Map([[rice.id, { code: '729', ...expected }]]) };
  state = setEstimate(state, id, estimate, at + 6);
  const saved = await sync(owner, home, state);
  assert.deepEqual(finishedTrips(saved), finishedTrips(state));
  assert.equal(setEstimate(saved, id, estimate, at + 7), saved, 'the order of keys that the database gives is not a change');

  const paid = await sync(owner, home, setPaidTotal(saved, id, 1050, at + 8));
  assert.deepEqual([finishedTrips(paid)[0]!.total, finishedTrips(paid)[0]!.totalFrom], [1050, 'receipt']);
  // Sending everything again, as after an answer that was lost, changes nothing.
  assert.equal((await send(owner, home, [{ kind: 'since', version: paid.version }, ...state.queue])).trips.length, 0);
});

test('a trip that never was a list is only a place, a time and an amount', async () => {
  const { owner, home } = await household();
  const at = Date.now() - 86_400_000;
  const state = addPaidTrip(NO_TRIPS, crypto.randomUUID(), { id: null, chain: null, name: ' שוק  מחנה יהודה ' }, at, 14_000, Date.now() - 1000);
  const [trip] = finishedTrips(await sync(owner, home, state));
  assert.deepEqual([trip], finishedTrips(state));
  assert.deepEqual([trip!.shop, trip!.finishedAt, trip!.total, trip!.totalFrom, trip!.lines],
    [{ id: null, chain: null, name: 'שוק מחנה יהודה' }, at, 14_000, 'receipt', []]);
  assert.equal(addPaidTrip(NO_TRIPS, 'x', { id: null, chain: null, name: ' ' }, at, 14_000, at), NO_TRIPS);
});

test('two people tick in the same trip, and each phone is sent only what is new to it', async () => {
  const { owner, home } = await household();
  const guest = await on.person();
  await on.call(guest, 'join_household', (await on.call<{ code: string }>(owner, 'create_invite', home)).code);
  const at = Date.now() - 10_000;
  let mine = await sync(owner, home, goTo(NO_TRIPS, crypto.randomUUID(), SHOP, at));
  const { id } = openTrip(mine)!;
  let theirs = await sync(guest, home, NO_TRIPS);
  mine = await sync(owner, home, putLine(mine, id, line('א', at + 1), at + 1));
  theirs = await sync(guest, home, putLine(theirs, id, line('ב', at + 2), at + 2));
  assert.deepEqual(openTrip(theirs)!.lines.map(({ name }) => name), ['א', 'ב']);
  mine = await sync(owner, home, mine);
  assert.deepEqual(openTrip(mine), openTrip(theirs));
  assert.equal((await send(owner, home, tripsModel.toSend(mine))).trips.length, 0);

  theirs = await sync(guest, home, deleteTrip(theirs, id, at + 3));
  assert.deepEqual([theirs.trips, (await sync(owner, home, mine)).trips], [[], []]);
  assert.deepEqual((await sync(owner, home, NO_TRIPS)).trips, []);
});

test('an older change never replaces a newer one', async () => {
  const { owner, home } = await household();
  const at = Date.now() - 10_000;
  const [trip, item] = [crypto.randomUUID(), line('א', at)];
  const { id, ...value } = item;
  const put = (time: number, now: unknown): Change[] => [{ kind: 'line', trip, id, at: time, line: now as null }];
  await send(owner, home, goTo(NO_TRIPS, trip, SHOP, at).queue);
  await send(owner, home, put(at + 50, null));
  await send(owner, home, put(at + 10, value));
  await send(owner, home, [{ kind: 'trip', id: trip, at: at + 90, fields: { finishedAt: at + 90 } }, { kind: 'trip', id: trip, at: at + 80, fields: { finishedAt: null } }]);
  const [kept] = (await send(owner, home, [])).trips;
  assert.deepEqual([kept!.lines[id]!.line, kept!.finishedAt], [null, at + 90]);
});

test('strangers see nothing, nobody writes around the function, and a trip of another household is left alone', async () => {
  const { owner, home } = await household();
  const other = await household();
  const state = goTo(NO_TRIPS, crypto.randomUUID(), SHOP, Date.now());
  await send(owner, home, state.queue);
  await assert.rejects(send(other.owner, home, []), /not_a_member/);
  await assert.rejects(send(null, home, []), /permission denied/);
  assert.deepEqual(await on.as(other.owner, 'select * from trips'), []);
  assert.equal((await on.as(owner, 'select * from trips')).length, 1);
  await assert.rejects(on.as(owner, 'delete from trips'), /permission denied/);
  await assert.rejects(on.as(owner, `update trips set version = 0`), /permission denied/);
  const { id } = openTrip(state)!;
  assert.deepEqual((await send(other.owner, other.home, [...state.queue, ...deleteTrip(state, id, Date.now()).queue])).trips, []);
  assert.equal((await send(owner, home, [])).trips[0]!.deleted, false);
});

test('nonsense is skipped without holding up the rest', async () => {
  const { owner, home } = await household();
  const at = Date.now() - 1000;
  const trip = crypto.randomUUID();
  const { id, ...value } = line('א', at);
  const good = goTo(NO_TRIPS, trip, SHOP, at).queue;
  const fields = (more: unknown) => ({ kind: 'trip', id: trip, at, fields: more });
  const bad = [
    null, 7, {}, { kind: 'trip', id: 'x', at, fields: {} }, { kind: 'trip', id: crypto.randomUUID(), at, fields: { finishedAt: 1 } }, fields(7),
    fields({ shop: { name: '' } }), fields({ startedAt: 'x' }), fields({ total: { amount: -1, from: 'receipt' } }), fields({ total: { amount: 5, from: 'x' } }), fields({ total: 7 }), fields({ finishedAt: 'x' }), fields({ other: 1 }),
    ...[7, {}, { ...value, name: '' }, { ...value, quantity: 0 }, { ...value, quantity: 'x' }, { ...value, tickedAt: null }, { ...value, priceFrom: 'x' }]
      .map((one) => ({ kind: 'line', trip, id, at, line: one })),
    { kind: 'line', trip, id: 'x', at, line: value }, { kind: 'line', trip: crypto.randomUUID(), id, at, line: value },
  ];
  const { trips } = await send(owner, home, [...good, ...bad, { kind: 'line', trip, id, at, line: { ...value, price: 'x', expected: { product: 5 }, more: 1 } }]);
  assert.equal(trips.length, 1);
  assert.deepEqual([trips[0]!.shop, trips[0]!.total, trips[0]!.finishedAt], [SHOP, null, null]);
  assert.deepEqual(trips[0]!.lines, { [id]: { at, line: value } });
  await assert.rejects(send(owner, home, { a: 1 }), /bad_changes/);
});

test('a line keeps what the receipt said about it', async () => {
  const { owner, home } = await household();
  const at = Date.now() - 1000;
  const trip = crypto.randomUUID();
  const read = { ...line('חלב', at), price: 990, priceFrom: 'receipt', printed: 'חלב תנובה', gap: 'price' } as TripLine;
  const state = finishTrip(putLine(goTo(NO_TRIPS, trip, SHOP, at), trip, read, at), trip, at + 1);
  assert.deepEqual(finishedTrips(await sync(owner, home, state)), finishedTrips(state));
  const { trips } = await send(owner, home, [{ kind: 'since', version: 0 }, { kind: 'line', trip, id: read.id, at: at + 5, line: { ...read, gap: 'why' } }]);
  assert.equal(trips[0]!.lines[read.id]!.line!.gap, null);
});

test('receipts are read for members only, and fifteen a day', async () => {
  const { owner } = await household();
  const count = (user: string | null) => on.call<string>(user, 'count_receipt_read');
  assert.equal(await count(await on.person()), 'not_a_member');
  await assert.rejects(count(null));
  for (let i = 0; i < 15; i++) assert.equal(await count(owner), 'ok');
  assert.equal(await count(owner), 'limit');
  for (let i = 0; i < 3; i++) { const { owner: other } = await household(); for (let j = 0; j < 15; j++) assert.equal(await count(other), 'ok'); }
  assert.equal(await count((await household()).owner), 'limit', 'sixty a day for everybody together');
});
