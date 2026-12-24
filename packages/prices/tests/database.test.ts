import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { CHAINS } from '../src/chains.ts';
import type { BranchPrices } from '../src/read.ts';
import { toRow } from '../src/save.ts';

const migration = new URL('../../../supabase/migrations/20261224160000_prices.sql', import.meta.url);
const item = (code: string, price: number) =>
  ({ code, barcode: code, name: `n${code}`, manufacturer: '', quantity: null, unit: '', weighted: false, price });
const prices = (items: ReturnType<typeof item>[]): BranchPrices => ({
  branch: { storeId: '7', name: 'א', address: 'ב', city: '3000' }, items, priceFile: 'f', promoFile: null,
  promos: [{ id: 'p', description: 'd', starts: null, ends: '2026-12-31T02:59', clubs: [], minBasket: 0, codes: ['1'], offer: { kind: 'percent', percent: 10 } }],
});

test('saving a branch replaces it, touches only what changed, and is closed to the app', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(await readFile(migration, 'utf8'));
  await db.exec('grant usage on schema public to anon, authenticated, service_role');
  const save = (p: BranchPrices) => {
    const row = toRow(CHAINS[0]!, p);
    return db.query('select public.save_branch_prices($1, $2, $3)', [row.p_branch, row.p_items, row.p_promos].map((v) => JSON.stringify(v)));
  };
  const read = async () => (await db.query<{ code: string; price: string; xmin: string }>('select code, price, xmin::text from public.prices order by code')).rows;

  await db.exec('set role service_role');
  await save(prices([item('1', 5), item('2', 6), item('3', 7)]));
  const before = await read();
  await save(prices([item('1', 5), item('2', 6.5), item('4', 8)]));
  const after = await read();
  assert.deepEqual(after.map((r) => [r.code, r.price]), [['1', '5.00'], ['2', '6.50'], ['4', '8.00']]);
  assert.equal(after[0]!.xmin, before[0]!.xmin, 'an unchanged price is not rewritten');
  assert.equal((await db.query('select 1 from public.promotions')).rows.length, 1);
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
