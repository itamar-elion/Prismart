// What a trip's items cost at the shop it is made to.
import { priceBasket, toAgorot } from '@prismart/basket';
import { toLines } from '@prismart/match';
import type { Match } from '@prismart/match';
import { forBasket } from '../settings/settings.ts';
import type { Settings } from '../settings/settings.ts';
import { toOffers } from '../shop/prices.ts';
import type { Prices } from '../shop/prices.ts';
import type { Estimate, Expected } from './trips.ts';

type Named = { id: string; name: string; quantity: number };

/** Everything counts as bought here, also what usually has a shop of its own. */
export const linesHere = (items: Named[], matches: Match[]) =>
  toLines(items.map(({ id, name, quantity }) => ({ id, name, quantity, place: null })), matches);

/** null: the branch's prices are missing or old. */
export function estimateAt(shopId: string | null, items: Named[], matches: Match[], prices: Prices, settings: Settings): Estimate | null {
  const [offer] = toOffers(prices, ({ id }) => id === shopId);
  if (!offer) return null;
  const sold = new Map(offer.items.map((item) => [item.code, item]));
  const texts = new Map(offer.promos.map(({ id, description }) => [id, description]));
  const { lines, receiptTotal } = priceBasket(offer, linesHere(items, matches).lines, forBasket(settings).household, prices.now);
  return {
    total: receiptTotal,
    lines: new Map(lines.map(({ lineId, code, amount, regular, price, promoId }) => {
      const item = sold.get(code)!;
      const expected: Expected = {
        product: item.name, byWeight: item.weighted, amount, unit: toAgorot(item.price), regular, price,
        promo: promoId === null ? null : { id: promoId, text: texts.get(promoId) ?? '' },
      };
      return [lineId, { code, ...expected }];
    })),
  };
}
