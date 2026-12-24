import type { Chain } from './chains.ts';
import type { BranchPrices } from './read.ts';

/** What the database function `save_branch_prices` takes. One call replaces everything known about a branch. */
export function toRow(chain: Chain, { branch, items, promos, priceFile }: BranchPrices) {
  return {
    p_branch: { chain: chain.key, chain_name: chain.name, store_id: branch.storeId, name: branch.name, address: branch.address, price_file: priceFile },
    p_items: items,
    p_promos: promos.map(({ minBasket, ...promo }) => ({ ...promo, min_basket: minBasket })),
  };
}

/** The key is the secret one, which passes over row level security. It never goes into the app. */
export async function saveToSupabase(url: string, key: string, chain: Chain, prices: BranchPrices): Promise<void> {
  const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/save_branch_prices`, {
    method: 'POST',
    // The new secret keys are not JWTs and go only in `apikey`; the old service_role key goes in both.
    headers: { apikey: key, 'content-type': 'application/json', ...(key.startsWith('eyJ') && { authorization: `Bearer ${key}` }) },
    body: JSON.stringify(toRow(chain, prices)),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Supabase answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}
