// From the list, the prices and the settings to one answer. Pure: the same three always give the same answer.
import { priceBasket, whereToShop } from '@prismart/basket';
import type { Agorot, Basket, RankedBranch, Split } from '@prismart/basket';
import { toLines } from '@prismart/match';
import type { Lines } from '@prismart/match';
import { placeOf } from '../list/groups.ts';
import type { Snapshot } from '../list/list.ts';
import { forBasket, isAway } from '../settings/settings.ts';
import type { Settings } from '../settings/settings.ts';
import { toOffers } from './prices.ts';
import type { Prices, Shop } from './prices.ts';

/** An item as it was priced. `amount` is in units, or in grams when the product is sold by weight. */
export type Priced = { id: string; product: string; byWeight: boolean; amount: number; regular: Agorot; price: Agorot; promo: string | null };

export type Answer = {
  /** The whole list at one branch. null: no branch in use sells anything on it. */
  best: { shop: Shop; basket: Basket; priced: Priced[] } | null;
  /** null when a second stop doesn't save enough. */
  split: { shop: Shop; split: Split } | null;
  /** Every branch that sells something on it, the best one first. */
  options: { shop: Shop; row: RankedBranch }[];
  /** Items that no branch in use sells. */
  soldNowhere: string[];
  /** Branches left out because their prices are old. Those the household never goes to are not mentioned. */
  old: Shop[];
  /** How many branches were compared. */
  compared: number;
};

/** What is still to buy, as packages/basket takes it. Items of a regular shop go into `fixedLines` and have no price. */
export function linesOf({ items, places, matches }: Snapshot): Lines {
  return toLines(items.filter((item) => item.bought === null)
    .map(({ id, name, quantity, category }) => ({ id, name, quantity, place: placeOf(places, category) })), matches);
}

/** The names behind the codes of a basket. */
function pricedLines({ branchId, lines }: Basket, { branches, products, promos, clubPromos = [] }: Prices): Priced[] {
  const prices = branches.find(({ id }) => id === branchId)!.prices;
  const sold = new Map(products.flatMap((product, i) => (prices[i] == null ? [] : [[product.code, product] as const])));
  const running = new Map([...promos, ...clubPromos].flatMap((promo) => (promo.branches.includes(branchId) ? [[promo.id, promo.description] as const] : [])));
  return lines.map(({ lineId, code, amount, regular, price, promoId }) => ({
    id: lineId, product: sold.get(code)?.name ?? '', byWeight: sold.get(code)?.weighted ?? false, amount, regular, price,
    promo: promoId === null ? null : running.get(promoId) ?? '',
  }));
}

export function answerFor({ lines, fixedLines }: Lines, prices: Prices, settings: Settings): Answer {
  const inUse = prices.branches.filter((shop) => !isAway(settings.away, shop));
  const shops = new Map<string, Shop>(inUse.map((shop) => [shop.id, shop]));
  const branches = toOffers(prices, (shop) => shops.has(shop.id));
  const { single, split, ranking, soldNowhere } = whereToShop({ lines, fixedLines, branches, ...forBasket(settings), now: prices.now });
  return {
    best: single && { shop: shops.get(single.branchId)!, basket: single, priced: pricedLines(single, prices) },
    split: split && { shop: shops.get(split.second.branchId)!, split },
    options: ranking.filter((row) => row.missing < lines.length).map((row) => ({ shop: shops.get(row.branchId)!, row })),
    soldNowhere,
    old: inUse.filter((shop) => !shop.fresh),
    compared: branches.length,
  };
}

/** The basket at one of the branches that were compared. null: its prices can't be used. */
export function basketAt(id: string, { lines }: Lines, prices: Prices, settings: Settings): Answer['best'] {
  const shop = prices.branches.find((one) => one.id === id);
  const [offer] = toOffers(prices, (one) => one.id === id);
  if (!shop || !offer) return null;
  const basket = priceBasket(offer, lines, forBasket(settings).household, prices.now);
  return { shop, basket, priced: pricedLines(basket, prices) };
}
