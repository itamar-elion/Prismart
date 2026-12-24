import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { addItem, buy, editItem, EMPTY, removeItems, restoreItems, setMatch, setPlace, view } from '../src/list/list.ts';
import type { Snapshot } from '../src/list/list.ts';
import { openDatabase } from './database.ts';

const TABLES = ['households', 'household_members', 'category_places', 'items', 'purchases', 'matches'];

let on: Awaited<ReturnType<typeof openDatabase>>;
before(async () => { on = await openDatabase(); });

async function household() {
  const owner = await on.person();
  const home = crypto.randomUUID();
  await on.call(owner, 'create_household', home);
  return { owner, home };
}

const MILK = { label: 'חלב 3%', anyBrand: false, byWeight: false, barcodes: ['7290000000008'], chainCodes: {} };

/** A household with one bought item, one rule and one chosen product, so that every table has a row. */
async function filled() {
  const { owner, home } = await household();
  const id = crypto.randomUUID();
  let state = addItem(EMPTY, id, 1000, { name: 'חלב', quantity: 2, category: 'dairy' });
  state = setPlace(state, 'meat', 'הקצב', 1000);
  state = buy(state, view(state).items[0]!, 2000);
  state = setMatch(state, 'חלב', MILK, 1000);
  await on.call(owner, 'sync_list', home, state.queue);
  return { owner, home, id };
}

const invite = async (user: string, home: string) =>
  (await on.call<{ code: string }>(user, 'create_invite', home)).code;

describe('who sees and changes a household', () => {
  test('a stranger sees nothing, and an invited person sees everything', async () => {
    const { owner, home } = await filled();
    const guest = await on.person();
    for (const table of TABLES) assert.deepEqual(await on.as(guest, `select * from ${table}`), [], table);

    await on.call(guest, 'join_household', await invite(owner, home));
    for (const table of TABLES) {
      const rows = await on.as(guest, `select * from ${table}`);
      assert.ok(rows.length > 0, table);
      assert.deepEqual(rows, await on.as(owner, `select * from ${table}`), table);
    }
    assert.equal((await on.call<Snapshot>(guest, 'sync_list', home, [])).items.length, 1);
  });

  test('someone who is not signed in is refused everywhere', async () => {
    const { home } = await filled();
    for (const table of [...TABLES, 'invites']) {
      await assert.rejects(on.as(null, `select * from ${table}`), /permission denied/, table);
    }
    await assert.rejects(on.call(null, 'sync_list', home, []), /permission denied/);
    await assert.rejects(on.call(null, 'join_household', 'x'), /permission denied/);
    await assert.rejects(on.call(null, 'create_household', crypto.randomUUID()), /permission denied/);
    await assert.rejects(on.call(null, 'create_invite', home), /permission denied/);
  });

  test('nobody adds themselves, or writes around the functions', async () => {
    const { owner, home, id } = await filled();
    const stranger = await on.person();
    for (const user of [stranger, owner]) {
      await assert.rejects(on.as(user, 'insert into household_members values ($1, $2)', [home, stranger]), /permission denied/);
      await assert.rejects(on.as(user, 'update items set name = $1', ['x']), /permission denied/);
      await assert.rejects(on.as(user, 'delete from purchases'), /permission denied/);
      await assert.rejects(on.as(user, 'select * from invites'), /permission denied/);
    }
    await assert.rejects(on.call(stranger, 'sync_list', home, []), /not_a_member/);
    await assert.rejects(on.call(stranger, 'create_invite', home), /not_a_member/);
    await assert.rejects(on.call(stranger, 'create_household', home), /not_a_member/);

    // Another household's item is out of reach even through one's own household.
    const other = await household();
    await on.call(other.owner, 'sync_list', other.home, [
      { kind: 'item', id, at: Date.now(), fields: { name: 'נגנב', deleted: true } },
    ]);
    assert.deepEqual(await on.as(owner, 'select name, deleted_at from items'), [{ name: 'חלב', deleted_at: null }]);
  });

  test('every table has row level security', async () => {
    const { rows } = await on.db.query(`select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
    assert.deepEqual(rows, []);
  });

  test('live updates cover the items, the rules, the chosen products, the settings and the trips', async () => {
    const { rows } = await on.db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`);
    assert.deepEqual(rows.map((row) => row.tablename), ['category_places', 'household_settings', 'items', 'matches', 'trips']);
  });
});

describe('invites', () => {
  test('a code works once, however it is typed', async () => {
    const { owner, home } = await household();
    const [first, second] = [await on.person(), await on.person()];
    const code = await invite(owner, home);
    assert.match(code, /^[2-9A-HJ-NP-Z]{10}$/);
    assert.equal(await on.call(first, 'join_household', ` ${code.slice(0, 5)}-${code.slice(5)} `.toLowerCase()), home);
    assert.equal(await on.call(first, 'join_household', code), home, 'the same person may repeat a lost call');
    await assert.rejects(on.call(second, 'join_household', code), /invite_used/);
    assert.deepEqual(await on.as(second, 'select * from households'), []);
  });

  test('an expired or invented code fails', async () => {
    const { owner, home } = await household();
    const guest = await on.person();
    const code = await invite(owner, home);
    await on.db.query('update invites set expires_at = now() where household_id = $1', [home]);
    await assert.rejects(on.call(guest, 'join_household', code), /invite_expired/);
    await assert.rejects(on.call(guest, 'join_household', 'AAAAAAAAAA'), /invite_not_found/);
    await assert.rejects(on.call(guest, 'join_household', ''), /invite_not_found/);
    assert.deepEqual(await on.as(guest, 'select * from household_members'), []);
  });

  test('a member who opens the code does not use it up', async () => {
    const { owner, home } = await household();
    const guest = await on.person();
    const code = await invite(owner, home);
    await on.call(owner, 'join_household', code);
    assert.equal(await on.call(guest, 'join_household', code), home);
  });

  test('codes differ and are not stored', async () => {
    const { owner, home } = await household();
    const codes = await Promise.all(Array.from({ length: 50 }, () => invite(owner, home)));
    assert.equal(new Set(codes).size, 50);
    const { rows } = await on.db.query('select invites::text as row from invites');
    assert.ok(codes.every((code) => !JSON.stringify(rows).includes(code)));
  });
});

describe('sync_list', () => {
  test('answers what the phone already showed, and sending twice changes nothing', async () => {
    const { owner, home } = await household();
    const now = Date.now() - 60_000;
    let state = addItem(EMPTY, crypto.randomUUID(), now, { name: 'עגבניות', quantity: 1, category: 'produce' });
    state = addItem(state, crypto.randomUUID(), now + 1, { name: 'לחם', quantity: 1, category: 'bread' });
    state = editItem(state, view(state).items[0]!, now + 2, { quantity: 3 });
    state = buy(state, view(state).items[1]!, now + 3);
    state = setPlace(state, 'produce', 'הירקן', now + 4);
  state = setMatch(state, 'עגבניות', { ...MILK, anyBrand: true, byWeight: true, barcodes: [], chainCodes: { a: ['1', '2'] } }, now + 5);
  state = setMatch(state, 'קמח', null, now + 6);
    const first = await on.call<Snapshot>(owner, 'sync_list', home, state.queue);
    assert.deepEqual(first, view(state));
    assert.deepEqual(await on.call(owner, 'sync_list', home, state.queue), first);
    assert.equal((await on.as(owner, 'select * from purchases')).length, 1);
  });

  test('a late change does not undo a newer one, but other fields still go in', async () => {
    const { owner, home, id } = await filled();
    const change = (at: number, fields: object) => ({ kind: 'item', id, at, fields });
    await on.call(owner, 'sync_list', home, [change(9000, { quantity: 5 })]);
    const { items } = await on.call<Snapshot>(owner, 'sync_list', home, [change(8000, { quantity: 1, name: 'חלב עיזים' })]);
    assert.equal(items[0]!.quantity, 5);
    assert.equal(items[0]!.name, 'חלב עיזים');
  });

  test('a deleted item stays deleted when an offline phone sends an old edit, and can be restored on purpose', async () => {
    const { owner, home, id } = await filled();
    const item = (await on.call<Snapshot>(owner, 'sync_list', home, [])).items[0]!;
    const removed = removeItems(EMPTY, [item], 5000);
    assert.deepEqual((await on.call<Snapshot>(owner, 'sync_list', home, removed.queue)).items, []);
    const late = [{ kind: 'item', id, at: 4000, fields: { name: 'חלב', quantity: 7, deleted: false } }];
    assert.deepEqual((await on.call<Snapshot>(owner, 'sync_list', home, late)).items, []);
    const back = await on.call<Snapshot>(owner, 'sync_list', home, restoreItems(EMPTY, [item], 5000).queue);
    assert.equal(back.items[0]!.id, id);
  });

  test('a phone whose clock runs ahead keeps its own order and does not block the others', async () => {
    const { owner, home, id } = await filled();
    const future = Date.now() + 86_400_000;
    const change = (at: number, quantity: number) => ({ kind: 'item', id, at, fields: { quantity } });
    const ahead = await on.call<Snapshot>(owner, 'sync_list', home, [change(future, 2), change(future + 1, 3)]);
    assert.equal(ahead.items[0]!.quantity, 3);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const { items } = await on.call<Snapshot>(owner, 'sync_list', home, [change(Date.now(), 4)]);
    assert.equal(items[0]!.quantity, 4);
  });

  test('a purchase keeps its date and place after the item is cleared, and an undone tick leaves none', async () => {
    const { owner, home, id } = await filled();
    const at = Date.now();
    const meat = crypto.randomUUID();
    await on.call(owner, 'sync_list', home, [
      { kind: 'item', id: meat, at: at - 9, fields: { name: 'עוף', quantity: 1, category: 'meat', bought: at - 5 } },
      { kind: 'item', id: meat, at, fields: { deleted: true } },
      { kind: 'item', id, at, fields: { bought: null } },
    ]);
    assert.deepEqual(await on.as(owner, 'select name, place, bought_by, bought_at from purchases'),
      [{ name: 'עוף', place: 'הקצב', bought_by: owner, bought_at: new Date(at - 5) }]);
  });

  test('the last choice of a product wins by its time, and only a sound one is kept', async () => {
    const { owner, home } = await household();
    const send = async (...changes: object[]) => (await on.call<Snapshot>(owner, 'sync_list', home,
      changes.map((change) => ({ kind: 'match', name: 'חלב', at: 5000, ...change })))).matches;
    assert.deepEqual(await send({ choice: MILK }), [{ name: 'חלב', choice: MILK, at: 5000 }]);
    assert.deepEqual(await send({ choice: null, at: 4000 }), [{ name: 'חלב', choice: MILK, at: 5000 }]);

    const own = { a: ['12'] };
    for (const wrong of [
      undefined, 7, [], {}, { ...MILK, label: ' ' }, { ...MILK, barcodes: [] }, { ...MILK, barcodes: ['x'] }, { ...MILK, barcodes: [7] },
      { ...MILK, barcodes: ['1', '2'] }, { ...MILK, chainCodes: own }, { ...MILK, anyBrand: 'yes' }, { ...MILK, chainCodes: { a: '1' } },
      { ...MILK, anyBrand: true, chainCodes: { a: [1] } }, { ...MILK, byWeight: undefined }, { ...MILK, label: 'x'.repeat(201) },
    ]) assert.deepEqual(await send({ choice: wrong, at: 6000 }), [{ name: 'חלב', choice: MILK, at: 5000 }], JSON.stringify(wrong));
    assert.equal((await send({ name: '', choice: MILK }, { name: 'x'.repeat(201), choice: MILK }, { at: 'x', choice: null })).length, 1);

    assert.deepEqual(await send({ choice: { ...MILK, anyBrand: true, chainCodes: own, extra: 'x' }, at: 7000 }),
      [{ name: 'חלב', choice: { ...MILK, anyBrand: true, chainCodes: own }, at: 7000 }]);
    // A clock that runs ahead does not hold the choice until then.
    const [ahead] = await send({ choice: null, at: Date.now() + 86_400_000 });
    assert.ok(ahead!.choice === null && ahead!.at <= Date.now());
  });

  test('nobody chooses products for a household they are not in, or around the function', async () => {
    const { owner, home } = await filled();
    const other = await household();
    const change = [{ kind: 'match', name: 'חלב', choice: null, at: Date.now() }];
    await assert.rejects(on.call(other.owner, 'sync_list', home, change), /not_a_member/);
    for (const user of [owner, other.owner]) {
      await assert.rejects(on.as(user, 'update matches set choice = null'), /permission denied/);
      await assert.rejects(on.as(user, 'delete from matches'), /permission denied/);
      await assert.rejects(on.as(user, `insert into matches values ($1, 'x', null, 1)`, [home]), /permission denied/);
      await assert.rejects(on.as(user, 'select private.sync_items($1, $2)', [home, '[]']), /permission denied/);
    }
    assert.deepEqual(await on.as(owner, 'select choice from matches'), [{ choice: MILK }]);
  });

  test('nonsense is skipped without holding up the rest', async () => {
    const { owner, home } = await household();
    const id = crypto.randomUUID();
    const { items } = await on.call<Snapshot>(owner, 'sync_list', home, [
      null, 7, {}, { kind: 'item' }, { kind: 'item', id: 'x', at: 1, fields: {} }, { kind: 'place', at: 1 },
      { kind: 'item', id: crypto.randomUUID(), at: 1, fields: { quantity: 2 } },
      { kind: 'item', id, at: 1, fields: { name: 'מלח', quantity: 'הרבה', category: '', bought: 'x', other: 1 } },
      { kind: 'item', id, at: 1, fields: { name: ' ', quantity: -3 } },
    ]);
    assert.equal(items.length, 1);
    assert.deepEqual({ ...items[0], clock: 0, created: 0 },
      { id, name: 'מלח', quantity: 0.01, category: 'other', bought: null, clock: 0, created: 0 });
    await assert.rejects(on.call(owner, 'sync_list', home, { a: 1 }), /bad_changes/);
  });
});
