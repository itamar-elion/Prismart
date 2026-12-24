import type { Chain } from './chains.ts';
import { decode } from './decode.ts';
import { type Branch, inJerusalem, type Item, parseBranches, parseItems } from './parse.ts';
import known from './known-branches.json' with { type: 'json' };
import { NoBranchesFile, openPortal, type Portal, type RemoteFile } from './portals.ts';
import { parsePromos, type Promo } from './promos.ts';

export type BranchPrices = { branch: Branch; items: Item[]; promos: Promo[]; priceFile: string; promoFile: string | null };
export type Failure = { chain: string; branch: string | null; reason: string };
export type Options = {
  portal?: Portal;
  /** Sees every file as it was downloaded. */
  keep?: (chain: Chain, name: string, data: Uint8Array) => Promise<void>;
  /** At most this many branches. */
  limit?: number;
  /** The branches to go by while the portal has no list of them. */
  known?: Branch[];
  save: (chain: Chain, prices: BranchPrices) => Promise<void>;
};

const reason = (error: unknown): string => {
  const { message, cause } = error as Error & { cause?: { code?: string; message?: string } };
  const why = cause?.code ?? cause?.message;
  return why ? `${message} (${why})` : message;
};

/** Reads one chain. A branch that fails is reported and the rest go on; what is already saved for it stays. */
export async function readChain(chain: Chain, options: Options): Promise<{ branches: Branch[]; failures: Failure[] }> {
  const failures: Failure[] = [];
  const portal = options.portal ?? openPortal(chain);
  const read = async (file: RemoteFile) => {
    const data = await file.read();
    await options.keep?.(chain, file.name, data);
    return decode(data);
  };

  let branches: Branch[] = [];
  let priceFiles: Map<string, RemoteFile>;
  let promoFiles: Map<string, RemoteFile>;
  try {
    const list = async () => parseBranches(await read(await portal.branches())).filter(inJerusalem);
    const remembered = options.known?.length ? options.known : (known as Record<string, Branch[]>)[chain.key];
    branches = (await list().catch((error: unknown) => {
      if (error instanceof NoBranchesFile && remembered?.length) return remembered;
      throw error;
    })).slice(0, options.limit);
    if (!branches.length) return { branches, failures };
    const ids = branches.map((branch) => branch.storeId);
    priceFiles = await portal.files('PriceFull', ids);
    promoFiles = await portal.files('PromoFull', ids);
  } catch (error) {
    return { branches, failures: [{ chain: chain.key, branch: null, reason: reason(error) }] };
  }

  for (const branch of branches) {
    const fail = (why: string) => failures.push({ chain: chain.key, branch: branch.storeId, reason: why });
    try {
      const priceFile = priceFiles.get(branch.storeId);
      if (!priceFile) {
        fail('No price file');
        continue;
      }
      const promoFile = promoFiles.get(branch.storeId);
      const items = parseItems(await read(priceFile));
      if (!items.length) throw new Error(`No prices in ${priceFile.name}`);
      const promos = promoFile ? parsePromos(await read(promoFile)) : [];
      await options.save(chain, { branch, items, promos, priceFile: priceFile.name, promoFile: promoFile?.name ?? null });
    } catch (error) {
      fail(reason(error));
    }
  }
  return { branches, failures };
}
