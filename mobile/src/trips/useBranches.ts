import { useEffect, useState } from 'react';
import type { Shop } from '../shop/prices.ts';
import { shopName } from '../shop/text.ts';
import { BRANCHES, storage } from '../storage.ts';
import { timeout } from '../supabase.ts';
import type { Supabase } from '../supabase.ts';

const TIMEOUT_MS = 15_000;

export type Branch = Pick<Shop, 'id' | 'chain' | 'chainName' | 'name' | 'address'>;

/** The branches whose prices are read. The last answer is kept, because a shop is where reception fails. */
export function useBranches(supabase: Supabase | null): Branch[] {
  const [branches, setBranches] = useState<Branch[]>([]);

  useEffect(() => {
    if (!supabase) return;
    let current = true;
    let fetched = false;
    void storage.get(BRANCHES).then((saved) => {
      if (saved && current && !fetched) setBranches(JSON.parse(saved) as Branch[]);
    }).catch(() => undefined);
    void supabase.from('branches').select('id, chain, chain_name, name, address').abortSignal(timeout(TIMEOUT_MS)).then(({ data }) => {
      if (!data?.length || !current) return;
      fetched = true;
      const all = data.map(({ id, chain, chain_name, name, address }): Branch => ({ id, chain, chainName: chain_name, name, address }))
        .sort((a, b) => shopName(a).localeCompare(shopName(b), 'he'));
      setBranches(all);
      void storage.set(BRANCHES, JSON.stringify(all)).catch(() => undefined);
    });
    return () => { current = false; };
  }, [supabase]);

  return branches;
}

/** The branches whose name, chain or address has every word that was written. */
export function findBranches(branches: Branch[], query: string): Branch[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  return branches.filter((branch) => {
    const text = `${shopName(branch)} ${branch.chainName} ${branch.address}`;
    return words.every((word) => text.includes(word));
  });
}
