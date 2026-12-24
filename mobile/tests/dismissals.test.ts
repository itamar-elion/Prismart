import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { Dismissal, Purchase } from '../src/runout/suggest.ts';
import { carryOver, NOTHING } from '../src/runout/history.ts';
import { openDatabase } from './database.ts';

let on: Awaited<ReturnType<typeof openDatabase>>;
before(async () => { on = await openDatabase(); });

/** Two people in one household. */
async function household() {
  const [owner, partner] = [await on.person(), await on.person()];
  const home = crypto.randomUUID();
  await on.call(owner, 'create_household', home);
  const { code } = await on.call<{ code: string }>(owner, 'create_invite', home);
  await on.call(partner, 'join_household', code);
  return { owner, partner, home };
}
const send = (user: string | null, home: string, changes: unknown) => on.call<Dismissal[]>(user, 'sync_dismissals', home, changes);
const said = (name = 'חלב', at = Date.now() - 1000) => ({ id: crypto.randomUUID(), name, at });

describe('sync_dismissals', () => {
  test('one person\'s answer reaches the other, once, and either can take it back', async () => {
    const { owner, partner, home } = await household();
    const one = said();
    assert.deepEqual(await send(owner, home, [one]), [one]);
    assert.deepEqual(await send(owner, home, [one]), [one], 'sent again after a lost answer');
    assert.deepEqual(await send(partner, home, []), [one]);
    assert.deepEqual(await on.as(partner, 'select id, name, dismissed_by from dismissals'),
      [{ id: one.id, name: 'חלב', dismissed_by: owner }]);
    assert.deepEqual(await send(partner, home, [{ id: one.id, undone: true }]), []);
    assert.deepEqual(await send(owner, home, [one, { id: one.id, undone: true }]), []);
  });

  test('a stranger neither reads nor writes, and nobody writes around the function', async () => {
    const { owner, home } = await household();
    const other = await household();
    const one = said();
    await send(owner, home, [one]);
    assert.deepEqual(await on.as(other.owner, 'select * from dismissals'), []);
    await assert.rejects(send(other.owner, home, []), /not_a_member/);
    await assert.rejects(send(null, home, []), /permission denied/);
    await assert.rejects(on.as(null, 'select * from dismissals'), /permission denied/);
    for (const user of [owner, other.owner]) {
      await assert.rejects(on.as(user, 'delete from dismissals'), /permission denied/);
      await assert.rejects(on.as(user, 'update dismissals set name = $1', ['x']), /permission denied/);
      await assert.rejects(on.as(user, 'insert into dismissals values ($1, $2, $3, now())', [crypto.randomUUID(), home, 'x']),
        /permission denied/);
    }
    // Another household's answer is out of reach even through one's own.
    await send(other.owner, other.home, [{ id: one.id, undone: true }, { ...one, name: 'נגנב' }]);
    assert.deepEqual(await send(owner, home, []), [one]);
    assert.deepEqual(await send(other.owner, other.home, []), []);
  });

  test('nonsense is skipped, and a clock that runs ahead is held to now', async () => {
    const { owner, home } = await household();
    const future = said('לחם', Date.now() + 86_400_000);
    const all = await send(owner, home, [
      null, 7, [], {}, { id: 'x', undone: true }, { id: crypto.randomUUID() }, { ...said(), name: '  ' }, { ...said(), at: 'x' },
      { ...said(), at: -1e30 }, future,
    ]);
    assert.deepEqual(all.map(({ name }) => name), ['לחם']);
    assert.ok(all[0]!.at <= Date.now());
    for (const bad of [{ a: 1 }, Array(501).fill(0)]) await assert.rejects(send(owner, home, bad), /bad_changes/);
  });
});

test('purchases made before the household was opened are recorded in it, off the list', async () => {
  const { owner, partner, home } = await household();
  const at = Date.now() - 40 * 86_400_000;
  const past: Purchase = { id: crypto.randomUUID(), name: 'קפה', quantity: 2, category: 'pantry', at };
  const { list } = carryOver({ ...NOTHING, purchases: [past] }, []);
  for (let time = 0; time < 2; time++) {
    assert.deepEqual((await on.call<{ items: unknown[] }>(owner, 'sync_list', home, list)).items, []);
  }
  assert.deepEqual(await on.as(partner, 'select item_id, name, quantity::float, category, bought_at from purchases'),
    [{ item_id: past.id, name: 'קפה', quantity: 2, category: 'pantry', bought_at: new Date(at) }]);
});
