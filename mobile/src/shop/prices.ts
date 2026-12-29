// What the database function `prices_for` is asked, and what it answers.
import type { BranchOffer, Line } from '@prismart/basket';
import type { Item, Promo } from '@prismart/prices';
import { clubsIn } from './clubs.ts';

export type Wanted = { barcodes: string[]; codes: Record<string, string[]> };

export type Shop = {
  /** '<chain>:<store id>' */
  id: string;
  chain: string;
  chainName: string;
  name: string;
  address: string;
  /** When its prices were written. All times are Israel's, YYYY-MM-DDTHH:MM. */
  asOf: string;
  /** Up to two days old. Older prices are not sent, and the branch is not recommended. */
  fresh: boolean;
  /** It publishes no prices: these are what the household paid there, and `asOf` is the oldest of them. */
  fromReceipts?: true;
};

export type Prices = {
  now: string;
  /** `prices` go in the order of `products`; null: not sold there. */
  branches: (Shop & { prices: (number | null)[] })[];
  products: Pick<Item, 'code' | 'barcode' | 'name' | 'weighted'>[];
  /** `products` are places in the list of products, `branches` are ids. */
  promos: Running[];
  /** Those that are only for some clubs, as the chain wrote them. Not there: the database is a version behind. */
  clubPromos?: (Running & { clubs: string[] })[];
};
type Running = Omit<Promo, 'codes' | 'clubs'> & { branches: string[]; products: number[] };

/** Everything the lines may mean, always in the same order, so that the same list is the same question. */
export function wantedFor(lines: Line[]): Wanted {
  const codes: Record<string, string[]> = {};
  for (const [chain, own] of lines.flatMap(({ chainCodes }) => Object.entries(chainCodes ?? {}))) {
    codes[chain] = [...(codes[chain] ?? []), ...own];
  }
  const sorted = (all: string[]) => [...new Set(all)].sort();
  return {
    barcodes: sorted(lines.flatMap(({ barcodes }) => barcodes)),
    codes: Object.fromEntries(Object.keys(codes).sort().map((chain) => [chain, sorted(codes[chain]!)])),
  };
}

/** The branches with prices that can be used, as packages/basket takes them. */
export function toOffers({ branches, products, promos, clubPromos = [] }: Prices, use: (shop: Shop) => boolean): BranchOffer[] {
  const offers = new Map<string, BranchOffer>();
  for (const branch of branches) {
    if (!branch.fresh || !use(branch)) continue;
    const items = products.flatMap((product, i): Item[] => {
      const price = branch.prices[i];
      return price == null ? [] : [{ ...product, price, manufacturer: '', quantity: null, unit: '' }];
    });
    offers.set(branch.id, { id: branch.id, chain: branch.chain, items, promos: [], ...(branch.fromReceipts && { partial: true }) });
  }
  const add = ({ branches: where, products: covered, ...rest }: Running, clubs: string[]) => {
    const promo: Promo = { ...rest, clubs, codes: covered.map((i) => products[i]!.code) };
    for (const id of where) offers.get(id)?.promos.push(promo);
  };
  for (const promo of promos) add(promo, []);
  for (const { clubs: written, ...promo } of clubPromos) {
    // All its branches are of one chain. Without a club we know, nobody is told of it.
    const clubs = clubsIn(promo.branches[0]?.split(':')[0] ?? '', written);
    if (clubs.length) add(promo, clubs);
  }
  return [...offers.values()];
}
