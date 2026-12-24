import type { PGlite } from '@electric-sql/pglite';
import { CHAINS, rows } from './catalogue.ts';

/** Puts the invented products into the database the way the daily job does: `perChain` branches for each chain. */
export async function loadCatalogue(db: PGlite, perChain = 2) {
  for (const chain of CHAINS) {
    const items = rows.filter((row) => row.chain === chain);
    for (let store = 1; store <= perChain; store++) {
      const branch = { chain, chain_name: chain, store_id: String(store), name: `${chain}-${store}`, address: '', price_file: 'f' };
      await db.query('select public.save_branch_prices($1, $2, $3)', [branch, items, []].map((value) => JSON.stringify(value)));
    }
  }
}
