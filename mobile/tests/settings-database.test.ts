import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { choose, hidePlace, NOTHING_SET, putBenefit, removeBenefit, setClub, setTrip, settingsModel, settingsOf, showPlace } from '../src/settings/settings.ts';
import type { Choice, OwnBenefit } from '../src/settings/settings.ts';
import { openDatabase } from './database.ts';

let on: Awaited<ReturnType<typeof openDatabase>>;
before(async () => { on = await openDatabase(); });

async function household() {
  const owner = await on.person();
  const home = crypto.randomUUID();
  await on.call(owner, 'create_household', home);
  return { owner, home };
}
const sync = (user: string | null, home: string, changes: unknown) => on.call<Choice[]>(user, 'sync_settings', home, changes);
const benefit = (rest: Partial<OwnBenefit> = {}): OwnBenefit =>
  ({ id: crypto.randomUUID(), chain: 'shufersal', off: { percent: 7 }, cap: null, min: null, shownOn: 'card', ...rest });

test('the server keeps exactly what the phone showed, and sending twice changes nothing', async () => {
  const { owner, home } = await household();
  assert.deepEqual(await sync(owner, home, []), []);
  let state = choose(NOTHING_SET, 'kosher', 'mehadrin', 1000);
  state = choose(state, 'secondStop', false, 1000);
  state = choose(state, 'leastSaving', 35.5, 1000);
  state = choose(state, 'area', 'שכונה', 1000);
  state = choose(state, 'budget', 2400, 1000);
  state = putBenefit(state, benefit({ off: { percent: 7.25 } }), 1000);
  state = putBenefit(state, benefit({ off: { amount: 15 }, cap: 60, min: 150.5, shownOn: 'receipt' }), 1000);
  state = setClub(setClub(state, 'shufersal-card', true, 1000), 'carrefour-app', false, 1000);
  state = hidePlace(state, { id: 'keshet', name: 'קשת טעמים' }, 1000);
  state = hidePlace(state, { id: 'keshet:12', name: 'סניף' }, 1000);
  state = showPlace(state, 'keshet:12', 1000);
  state = setTrip(state, { main: 'א', second: 'ב', moved: [crypto.randomUUID()] }, 1000);
  const gone = benefit();
  state = removeBenefit(putBenefit(state, gone, 1000), gone.id, 1000);
  const saved = await sync(owner, home, state.queue);
  assert.deepEqual(settingsOf({ saved, queue: [] }), settingsOf(state));
  assert.deepEqual(await sync(owner, home, state.queue), saved);
  assert.deepEqual(saved, settingsModel.keepHere(state).saved.sort((a, b) => (a.key < b.key ? -1 : 1)));
});

test('members share the settings; strangers and signed out people get nothing; nobody writes around the function', async () => {
  const { owner, home } = await household();
  await sync(owner, home, choose(NOTHING_SET, 'kosher', 'kosher', 1).queue);
  const [guest, stranger] = [await on.person(), await on.person()];
  const { code } = await on.call<{ code: string }>(owner, 'create_invite', home);
  await on.call(guest, 'join_household', code);
  assert.equal((await sync(guest, home, []))[0]!.value, 'kosher');
  assert.equal((await on.as(guest, 'select * from household_settings')).length, 1);

  assert.deepEqual(await on.as(stranger, 'select * from household_settings'), []);
  await assert.rejects(sync(stranger, home, choose(NOTHING_SET, 'kosher', 'any', 2).queue), /not_a_member/);
  await assert.rejects(on.as(null, 'select * from household_settings'), /permission denied/);
  await assert.rejects(sync(null, home, []), /permission denied/);
  for (const user of [owner, stranger]) {
    await assert.rejects(on.as(user, 'insert into household_settings values ($1, $2, $3, 1)', [home, 'kosher', '"any"']), /permission denied/);
    await assert.rejects(on.as(user, 'update household_settings set set_at = 0'), /permission denied/);
    await assert.rejects(on.as(user, 'delete from household_settings'), /permission denied/);
    await assert.rejects(on.as(user, `select private.checked_setting('kosher', '"any"')`), /permission denied/);
  }
});

test('for each choice the latest wins, whatever order they arrive in', async () => {
  const { owner, home } = await household();
  await sync(owner, home, [{ key: 'kosher', value: 'kosher', at: 200 }]);
  const saved = await sync(owner, home, [{ key: 'kosher', value: 'any', at: 100 }, { key: 'area', value: 'עיר', at: 100 }]);
  assert.equal(settingsOf({ saved, queue: [] }).kosher, 'kosher');
  assert.equal(settingsOf({ saved, queue: [] }).area, 'עיר');

  const { id, ...value } = benefit();
  await sync(owner, home, [{ key: `benefit:${id}`, value: null, at: 300 }]);
  const late = await sync(owner, home, [{ key: `benefit:${id}`, value, at: 200 }]);
  assert.deepEqual(settingsOf({ saved: late, queue: [] }).benefits, []);
});

test('a budget can be taken back', async () => {
  const { owner, home } = await household();
  const set = choose(NOTHING_SET, 'budget', 2400, 1);
  const saved = await sync(owner, home, choose(set, 'budget', 0, 2).queue);
  assert.deepEqual(saved, [{ key: 'budget', value: 0, at: 2 }]);
});

test('a phone whose clock runs ahead does not block the others', async () => {
  const { owner, home } = await household();
  await sync(owner, home, [{ key: 'kosher', value: 'kosher', at: Date.now() + 86_400_000 }]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const [saved] = await sync(owner, home, [{ key: 'kosher', value: 'any', at: Date.now() }]);
  assert.equal(saved!.value, 'any');
});

test('nonsense is skipped without holding up the rest', async () => {
  const { owner, home } = await household();
  const { id, ...value } = benefit();
  const key = `benefit:${id}`;
  const trip = { main: 'א', second: 'ב', moved: [id] };
  const bad: unknown[] = [
    null, 7, {}, { key: 'kosher' }, { key: 'kosher', value: 'any' }, { key: 'kosher', value: 'maybe', at: 1 },
    { key: 'kosher', value: null, at: 1 }, { key: 'secondStop', value: 'yes', at: 1 }, { key: 'leastSaving', value: -5, at: 1 },
    { key: 'leastSaving', value: 1e9, at: 1 }, { key: 'area', value: 5, at: 1 },
    { key: 'budget', value: -1, at: 1 }, { key: 'budget', value: 100_001, at: 1 }, { key: 'budget', value: null, at: 1 }, { key: 'other', value: 1, at: 1 },
    { key: 'benefit:x', value, at: 1 }, { key: 'benefit:x', value: null, at: 1 }, { value: null, at: 1 },
    { key: 'away:', value: 'x', at: 1 }, { key: 'away:a', value: ' ', at: 1 }, { key: 'away:a', value: 7, at: 1 }, { key: 'away:a:b:c', value: 'x', at: 1 },
    { key: 'away:a b', value: null, at: 1 }, { key: 'trips', value: null, at: 1 },
    ...[7, 'x', {}, { ...trip, main: '' }, { ...trip, second: 5 }, { ...trip, moved: [] }, { ...trip, moved: ['x'] }, { ...trip, moved: 'x' }]
      .map((v) => ({ key: 'trip', value: v, at: 1 })),
    ...[7, [], 'x', { ...value, chain: '' }, { ...value, chain: 5 }, { ...value, shownOn: 'x' }, { ...value, off: {} }, { ...value, off: 7 },
      { ...value, off: { percent: 101 } }, { ...value, off: { percent: 0.001 } }, { ...value, off: { percent: 5, amount: 5 } },
      { ...value, cap: 0 }, { ...value, cap: 'x' }, { ...value, min: -1 }, { ...value, min: 'x' }].map((v) => ({ key, value: v, at: 1 })),
  ];
  const saved = await sync(owner, home, [...bad, { key: 'area', value: `  ${'א'.repeat(80)}`, at: -5 }, { key, value: { ...value, more: 1 }, at: 1 }]);
  assert.deepEqual(saved, [{ key: 'area', value: 'א'.repeat(60), at: 0 }, { key, value, at: 1 }]);
  await assert.rejects(sync(owner, home, { a: 1 }), /bad_changes/);
});
