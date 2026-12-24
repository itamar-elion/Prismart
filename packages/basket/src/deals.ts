import type { Promo } from '@prismart/prices';
import { allocate, share, toAgorot, toBasisPoints, type Agorot } from './money.ts';

type CompiledOffer =
  | { kind: 'price'; qty: number; total: Agorot }
  | { kind: 'percent'; off: number }
  | { kind: 'more'; qty: number; get: number; off: number };

/** A promotion the household can use now, with its amounts in agorot. */
export type Deal = {
  id: string;
  minBasket: Agorot;
  offer: CompiledOffer;
  /** How many times a purchase can use it. Infinity: no limit. */
  limit: number;
};

export const before = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function usable(promo: Promo, clubs: ReadonlySet<string>, now: string): boolean {
  if ((promo.starts !== null && promo.starts > now) || promo.ends < now) return false;
  // '?' is how the price reader marks a promotion that doesn't say who it is for.
  return promo.clubs.length === 0 || promo.clubs.some((club) => club !== '?' && clubs.has(club.trim()));
}

export function toDeal({ id, minBasket, offer }: Promo): Deal {
  const compiled: CompiledOffer =
    offer.kind === 'price' ? { kind: 'price', qty: offer.qty, total: toAgorot(offer.total) }
    : offer.kind === 'percent' ? { kind: 'percent', off: toBasisPoints(offer.percent) }
    : { kind: 'more', qty: offer.qty, get: offer.get, off: toBasisPoints(offer.percent) };
  return { id, minBasket: toAgorot(minBasket), offer: compiled, limit: offer.times ?? Infinity };
}

/** Whether units of different products can complete the deal together. */
export const takesSeveral = ({ offer }: Deal): boolean => offer.kind === 'more' || (offer.kind === 'price' && offer.qty > 1);

/** Whether what one product takes of the deal changes what is left for another: they complete it, or use up its limit. */
export const isShared = (deal: Deal): boolean => takesSeveral(deal) || deal.limit < Infinity;

const SINGLE = 'A percentage without a limit is taken off each product alone';

/** Units of one product. */
export type Run = { price: Agorot; units: number };
export type DealResult = { costs: Agorot[]; total: Agorot; times: number };

/**
 * What the runs cost together under one deal; `runs` go from the dearest to the cheapest. Full sets are made of the
 * dearest units, the cheapest of each set is the discounted one, and what is left over pays the regular price.
 */
export function applyDeal({ offer, limit }: Deal, runs: Run[]): DealResult {
  const costs = runs.map((run) => run.price * run.units);
  let times = 0;

  if (offer.kind === 'percent') {
    if (limit === Infinity) throw new TypeError(SINGLE);
    runs.forEach((run, i) => {
      const count = Math.min(limit - times, run.units);
      costs[i]! -= count * share(run.price, offer.off);
      times += count;
    });
  } else if (offer.kind === 'price') {
    const units = runs.reduce((sum, run) => sum + run.units, 0);
    let run = 0;
    let used = 0;
    // The sets only get cheaper, so the first one not worth the deal's price ends it.
    for (const sets = Math.min(limit, Math.floor(units / offer.qty)); times < sets; times++) {
      let regular = 0;
      for (let need = offer.qty; need > 0;) {
        if (used === runs[run]!.units) { run++; used = 0; continue; }
        const take = Math.min(need, runs[run]!.units - used);
        regular += take * runs[run]!.price;
        used += take;
        need -= take;
      }
      if (regular <= offer.total) break;
    }
    let left = times * offer.qty;
    const covered = runs.map(({ price, units: own }, i) => {
      const count = Math.min(left, own);
      left -= count;
      costs[i]! -= count * price;
      return count * price;
    });
    allocate(times * offer.total, covered).forEach((part, i) => { costs[i]! += part; });
  } else {
    const size = offer.qty + offer.get;
    times = Math.min(limit, Math.floor(runs.reduce((sum, run) => sum + run.units, 0) / size));
    // How many of the first `n` units are discounted.
    const discounted = (n: number) => {
      const inSets = Math.min(n, times * size);
      return Math.floor(inSets / size) * offer.get + Math.max(0, (inSets % size) - offer.qty);
    };
    let start = 0;
    runs.forEach((run, i) => {
      costs[i]! -= (discounted(start + run.units) - discounted(start)) * share(run.price, offer.off);
      start += run.units;
    });
  }
  return { costs, total: costs.reduce((a, b) => a + b, 0), times };
}

/** The same for one product alone, which is most of the work. */
export function applyAlone({ offer, limit }: Deal, price: Agorot, units: number): { total: Agorot; times: number } {
  const regular = price * units;
  if (offer.kind === 'percent') {
    const times = Math.min(limit, units);
    return { total: regular - share(price, offer.off) * times, times };
  }
  if (offer.kind === 'price') {
    const times = offer.qty * price > offer.total ? Math.min(limit, Math.floor(units / offer.qty)) : 0;
    return { total: regular - times * (offer.qty * price - offer.total), times };
  }
  const times = Math.min(limit, Math.floor(units / (offer.qty + offer.get)));
  return { total: regular - times * offer.get * share(price, offer.off), times };
}

/** The total of `applyDeal` for the runs that `taken` gives to deal `d`. It runs constantly, so it allocates nothing. */
export function totalTogether({ offer, limit }: Deal, prices: Agorot[], units: number[], taken: number[], d: number): Agorot {
  if (offer.kind === 'percent' && limit === Infinity) throw new TypeError(SINGLE);
  const size = offer.kind === 'price' ? offer.qty : offer.kind === 'more' ? offer.qty + offer.get : 1;
  let sets = 0;
  let total = 0;
  let inSet = 0; // units in the set being filled
  let regular = 0; // and their regular price
  let off = 0; // and what is taken off them, for `more`
  let worth = true;
  for (let i = 0; i < prices.length; i++) {
    if (taken[i] !== d) continue;
    const price = prices[i]!;
    total += price * units[i]!;
    for (let left = units[i]!; left > 0 && worth;) {
      const count = Math.min(left, size - inSet);
      if (offer.kind === 'more') off += Math.max(0, inSet + count - Math.max(inSet, offer.qty)) * share(price, offer.off);
      else if (offer.kind === 'percent') off += share(price, offer.off);
      regular += count * price;
      inSet += count;
      left -= count;
      if (inSet < size) break;
      const saved = offer.kind === 'price' ? regular - offer.total : off;
      if (saved > 0) total -= saved;
      if (saved <= 0 || ++sets === limit) worth = false; // the sets only get cheaper
      inSet = regular = off = 0;
    }
  }
  return total;
}
