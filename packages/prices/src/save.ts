import type { Chain } from './chains.ts';
import type { Fetch } from './http.ts';
import type { Branch } from './parse.ts';
import type { BranchPrices } from './read.ts';

/** The live project. Its address is public. */
export const SUPABASE_URL = 'https://vthiudykafqempxvtxyl.supabase.co';

// The new secret keys are not JWTs and go only in `apikey`; the old service_role key goes in both.
const keyHeaders = (key: string): Record<string, string> =>
  ({ apikey: key, ...(key.startsWith('eyJ') && { authorization: `Bearer ${key}` }) });

async function answer(response: Response): Promise<Response> {
  if (response.ok) return response;
  throw new Error(`Supabase answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

/** The Jerusalem branches of a chain that were saved before, for when its portal has no list of them. */
export async function savedBranches(url: string, key: string, chain: Chain): Promise<Branch[]> {
  const query = new URLSearchParams({ select: 'store_id,name,address', chain: `eq.${chain.key}` });
  const response = await answer(await fetch(`${url}/rest/v1/branches?${query}`, { headers: keyHeaders(key), signal: AbortSignal.timeout(30_000) }));
  const rows = (await response.json()) as { store_id: string; name: string; address: string }[];
  return rows.map((row) => ({ storeId: row.store_id, name: row.name, address: row.address, city: 'ירושלים' }));
}

/** What the database function `save_branch_prices` takes. One call replaces everything known about a branch. */
export function toRow(chain: Chain, { branch, items, promos, priceFile }: BranchPrices) {
  return {
    p_branch: { chain: chain.key, chain_name: chain.name, store_id: branch.storeId, name: branch.name, address: branch.address, price_file: priceFile },
    p_items: items,
    p_promos: promos.map(({ minBasket, ...promo }) => ({ ...promo, min_basket: minBasket })),
  };
}

/**
 * The key is the secret one, which passes over row level security. It never goes into the app.
 * A database that is busy, or that ran out of time, is asked again: saving is all or nothing, so nothing is left halfway.
 */
export async function saveToSupabase(url: string, key: string, chain: Chain, prices: BranchPrices, send: Fetch = fetch,
  wait = (ms: number): Promise<unknown> => new Promise((done) => setTimeout(done, ms))): Promise<void> {
  const body = JSON.stringify(toRow(chain, prices));
  for (let attempt = 1; ; attempt++) {
    const response = await send(`${url}/rest/v1/rpc/save_branch_prices`, {
      method: 'POST',
      headers: { ...keyHeaders(key), 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(120_000),
    });
    if (response.status < 500 || attempt === 3) return void (await answer(response));
    await response.body?.cancel();
    await wait(5000 * attempt);
  }
}
