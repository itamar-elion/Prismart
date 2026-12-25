import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { CHAINS } from '../src/chains.ts';
import type { BranchPrices } from '../src/read.ts';
import { saveToSupabase, toRow } from '../src/save.ts';

const migrations = ['20261224160000_prices.sql', '20261225190000_save_changes_only.sql']
  .map((name) => new URL(`../../../supabase/migrations/${name}`, import.meta.url));
const item = (code: string, price: number) =>
  ({ code, barcode: code, name: `n${code}`, manufacturer: '', quantity: null, unit: '', weighted: false, price });
const prices = (items: ReturnType<typeof item>[]): BranchPrices => ({
  branch: { storeId: '7', name: 'א', address: 'ב', city: '3000' }, items, priceFile: 'f', promoFile: null,
  promos: [{ id: 'p', description: 'd', starts: null, ends: '2026-12-31T02:59', clubs: [], minBasket: 0, codes: ['1'], offer: { kind: 'percent', percent: 10 } }],
});

test('saving a branch replaces it, touches only what changed, and is closed to the app', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  for (const migration of migrations) await db.exec(await readFile(migration, 'utf8'));
  await db.exec('grant usage on schema public to anon, authenticated, service_role');
  const save = (p: BranchPrices) => {
    const row = toRow(CHAINS[0]!, p);
    return db.query('select public.save_branch_prices($1, $2, $3)', [row.p_branch, row.p_items, row.p_promos].map((v) => JSON.stringify(v)));
  };
  const read = async () => (await db.query<{ code: string; price: string; xmin: string }>('select code, price, xmin::text from public.prices order by code')).rows;

  // xmin changes when a row is written, xmax when it is only locked, which is a write to the disk as well.
  const marks = async () => (await db.query(`select 'product' as kind, code as id, xmin::text, xmax::text from public.products
    union all select 'price', code, xmin::text, xmax::text from public.prices
    union all select 'promotion', id, xmin::text, xmax::text from public.promotions order by 1, 2`)).rows;

  await db.exec('set role service_role');
  await save(prices([item('1', 5), item('2', 6), item('3', 7)]));
  const before = await read();
  const untouched = await marks();
  await save(prices([item('1', 5), item('2', 6), item('3', 7)]));
  assert.deepEqual(await marks(), untouched, 'saving the same again touches nothing');
  await save(prices([item('1', 5), item('2', 6.5), item('4', 8)]));
  const after = await read();
  assert.deepEqual(after.map((r) => [r.code, r.price]), [['1', '5.00'], ['2', '6.50'], ['4', '8.00']]);
  assert.equal(after[0]!.xmin, before[0]!.xmin, 'an unchanged price is not rewritten');
  assert.equal((await db.query('select 1 from public.promotions')).rows.length, 1);

  const next = prices([{ ...item('1', 5), name: 'new' }, item('2', 6.5), item('4', 8)]);
  await save({ ...next, promos: [{ ...next.promos[0]!, codes: ['1', '2'] }, { ...next.promos[0]!, id: 'q' }] });
  assert.equal((await db.query<{ name: string }>("select name from public.products where code = '1'")).rows[0]!.name, 'new');
  assert.deepEqual((await db.query('select id, codes from public.promotions order by id')).rows,
    [{ id: 'p', codes: ['1', '2'] }, { id: 'q', codes: ['1'] }]);
  await save({ ...next, promos: [] });
  assert.equal((await db.query('select 1 from public.promotions')).rows.length, 0);
  await assert.rejects(save(prices([])), /No prices/);
  assert.equal((await read()).length, 3);

  await db.exec('set role authenticated');
  assert.equal((await read()).length, 3);
  await assert.rejects(save(prices([item('1', 1)])), /permission denied/);
  await assert.rejects(db.exec("update public.prices set price = 1"), /permission denied/);
  await db.exec('set role anon');
  await assert.rejects(read(), /permission denied/);
  await db.close();
});

test('a save that ran out of time is tried again, a refusal is not', async () => {
  const statuses = [500, 200];
  let calls = 0;
  const send = async () => new Response('{"code":"57014"}', { status: statuses[calls++] ?? 500 });
  const none = async () => {};
  const save = () => saveToSupabase('https://example.com', 'k', CHAINS[0]!, prices([item('1', 5)]), send, none);
  await save();
  assert.equal(calls, 2);
  await assert.rejects(save(), /57014/);
  assert.equal(calls, 5);
  calls = 0;
  statuses[0] = 401;
  await assert.rejects(save(), /401/);
  assert.equal(calls, 1);
});
