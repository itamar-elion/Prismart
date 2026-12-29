// Shops that publish no prices, such as a stock shop or a small cleaning shop. What the household's receipts say it paid
// there stands in for the file, so that they can be compared too.
import { isBarcode } from '@prismart/prices/barcode';
import type { Prices, Shop } from '../shop/prices.ts';
import { shopName } from '../shop/text.ts';
import type { Trip } from './trips.ts';

/** After this a price that was paid says little about today. Longer than for a chain, because nothing else is known. */
const COUNTS_MS = 60 * 24 * 60 * 60 * 1000;

const plain = (name: string) => name.trim().replace(/\s+/g, ' ');

/** Short, and without the characters that a hidden place can't have in its key. The same name always gives the same id. */
function chainOf(name: string): string {
  let hash = 0x811c9dc5;
  for (const letter of name) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193) >>> 0;
  return `receipts-${hash.toString(36)}`;
}

/** YYYY-MM-DDTHH:MM on the phone's clock, as the times of the files are written. */
function moment(ms: number): string {
  const at = new Date(ms);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
}

/**
 * The prices, with a branch for every shop that is known only from receipts. The latest price of each product counts. A
 * product is known by the barcode that was printed; what is sold by weight is left out, because a trip doesn't keep it.
 */
export function withReceiptShops(prices: Prices, trips: Trip[], now: number): Prices {
  const places = new Map(prices.products.flatMap(({ code, weighted }, i) => (isBarcode(code) && !weighted ? [[code, i] as const] : [])));
  const published = new Set(prices.branches.map(shopName));
  const shops = new Map<string, Map<number, { price: number; at: number }>>();
  for (const { shop, finishedAt, lines } of [...trips].sort((a, b) => a.finishedAt - b.finishedAt)) {
    const name = plain(shop.name);
    if (shop.id !== null || published.has(name) || now - finishedAt > COUNTS_MS) continue;
    for (const { code, price, priceFrom, quantity: listed, expected } of lines) {
      // Five carrots on the list may be one bag.
      const quantity = expected && !expected.byWeight ? expected.amount : listed;
      const place = code === null ? undefined : places.get(code);
      if (place === undefined || price === null || price <= 0 || priceFrom !== 'receipt') continue;
      if (!Number.isInteger(quantity) || quantity < 1) continue;
      const paid = shops.get(name) ?? new Map<number, { price: number; at: number }>();
      paid.set(place, { price: Math.round(price / quantity) / 100, at: finishedAt });
      shops.set(name, paid);
    }
  }
  if (!shops.size) return prices;
  const added = [...shops].map(([name, paid]): Shop & { prices: (number | null)[] } => {
    const chain = chainOf(name);
    return {
      id: `${chain}:1`, chain, chainName: name, name, address: '', fresh: true, fromReceipts: true,
      // The oldest one that counts, so that the prices are never said to be newer than they are.
      asOf: moment(Math.min(...[...paid.values()].map(({ at }) => at))),
      prices: prices.products.map((_, i) => paid.get(i)?.price ?? null),
    };
  });
  return { ...prices, branches: [...prices.branches, ...added] };
}
