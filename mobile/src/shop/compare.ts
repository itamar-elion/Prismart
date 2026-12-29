// The branches as baskets: which are full, in what order, and what is put in front of the person. Pure.
import type { Point } from '../nearby/places.ts';
import type { Answer } from './answer.ts';
import { metersTo } from './near.ts';
import type { Shop } from './prices.ts';

export type Order = 'cheap' | 'near';

export type ShopBasket = {
  shop: Shop;
  /** In agorot, for what it sells. */
  total: number;
  /** What it lacks although another branch sells it. */
  missing: string[];
  full: boolean;
  meters: number | null;
};

/** Every branch, the full ones first. */
export function shopBaskets({ options, soldNowhere }: Pick<Answer, 'options' | 'soldNowhere'>, from: Point | null, order: Order): { full: ShopBasket[]; almost: ShopBasket[] } {
  const nowhere = new Set(soldNowhere);
  // The options come with the cheapest first, and a sort keeps that where it has nothing to say.
  const all = options.map(({ shop, row }): ShopBasket => {
    const missing = row.missingLineIds.filter((id) => !nowhere.has(id));
    return { shop, total: row.finalTotal, missing, full: missing.length === 0, meters: metersTo(from, shop) };
  });
  const near = (a: ShopBasket, b: ShopBasket) => (a.meters ?? Infinity) - (b.meters ?? Infinity) || 0;
  const almost = all.filter(({ full }) => !full);
  return {
    full: all.filter(({ full }) => full).sort(order === 'near' ? near : (a, b) => a.total - b.total),
    almost: order === 'near' ? almost.sort(near) : almost.sort((a, b) => a.missing.length - b.missing.length),
  };
}

/** Which items go to the second shop: those that are cheaper there, and what the main one doesn't have. */
export function movedAtFirst({ best, split, rest }: Pick<Answer, 'best' | 'split' | 'rest'>, soldThere: (id: string) => boolean): string[] {
  const lacks = (best?.basket.missing ?? []).map(({ lineId }) => lineId).filter(soldThere);
  return [...new Set([...(split?.split.movedLineIds ?? rest?.ids ?? []), ...lacks])];
}
