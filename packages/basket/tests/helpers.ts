import type { Item, Offer, Promo } from '@prismart/prices';
import type { BranchOffer, Household, Line } from '../src/index.ts';
import { priceBasket } from '../src/index.ts';

export const NOW = '2026-06-15T10:00';
export const NOBODY: Household = { clubs: [], benefits: [] };

/** Barcodes in tests are 7290001, 7290002... `code(1)` is the first. */
export const code = (n: number): string => String(7290000 + n);

export const item = (n: number, price: number, rest: Partial<Item> = {}): Item => ({
  code: code(n), barcode: code(n), name: `Product ${n}`, manufacturer: '', quantity: 1, unit: '', weighted: false, price, ...rest,
});

export const promo = (id: string, products: number[], offer: Offer, rest: Partial<Promo> = {}): Promo => ({
  id, description: '', starts: '2026-06-01T00:00', ends: '2026-06-30T23:59', clubs: [], minBasket: 0, codes: products.map(code), offer, ...rest,
});

export const line = (id: string, quantity: number, products: number[], rest: Partial<Line> = {}): Line => ({
  id, quantity, barcodes: products.map(code), ...rest,
});

export const branch = (id: string, items: Item[], promos: Promo[] = [], chain = id): BranchOffer => ({ id, chain, items, promos });

export function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
  return { next, int, pick: <T>(list: readonly T[]): T => list[int(0, list.length - 1)]!, chance: (p: number) => next() < p };
}

/** A small random shopping: dense with promotions, basket sizes and benefits, far more than a real one. */
export function randomShopping(seed: number) {
  const r = random(seed);
  const products = r.int(4, 10);
  const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const usual = range(products).map(() => r.int(200, 4000));
  const some = (most: number) => [...new Set(range(r.int(1, most)).map(() => r.int(1, products)))];
  const lines = range(r.int(3, 8)).map((n) => line(`l${n}`, r.int(1, 4), some(3)));
  const offer = (): Offer => ({ ...anyOffer(), ...(r.chance(0.3) && { times: r.int(1, 2) }) });
  const anyOffer = (): Offer => {
    const kind = r.int(0, 3);
    if (kind === 0) return { kind: 'percent', percent: r.pick([10, 20, 33.33, 50]) };
    if (kind === 1) return { kind: 'more', qty: r.int(1, 2), get: 1, percent: r.pick([50, 100]) };
    return { kind: 'price', qty: r.int(1, 3), total: r.int(300, 6000) / 100 };
  };
  const chains = ['a', 'b', 'c'];
  const branches = range(3).map((n) => branch(
    `s${n}`,
    range(products).filter(() => !r.chance(0.12)).map((p) => item(p, Math.round(usual[p - 1]! * (0.75 + r.next() / 2)) / 100)),
    range(r.int(0, 5)).map((p) => promo(`p${p}`, some(4), offer(), {
      minBasket: r.chance(0.25) ? r.int(20, 120) : 0, clubs: r.chance(0.2) ? ['club'] : [],
    })),
    r.pick(chains),
  ));
  const household: Household = {
    clubs: r.chance(0.5) ? [{ chain: 'a', club: 'club' }] : [],
    benefits: range(r.int(0, 3)).map((n) => ({
      id: `b${n}`,
      chain: r.pick(chains),
      off: r.chance(0.7) ? { percent: r.pick([5, 7, 10]) } : { amount: r.int(5, 30) },
      shownOn: r.pick(['receipt', 'card'] as const),
      ...(r.chance(0.4) && { minPurchase: r.int(20, 120) }),
      ...(r.chance(0.3) && { monthlyCap: { amount: r.int(5, 20), used: r.int(0, 10) } }),
      ...(r.chance(0.3) && { excludedCodes: some(2).map(code) }),
    })),
  };
  return { lines, branches, household };
}

/** The best final total of two trips, by pricing every way to divide the lines from scratch. */
export function bruteForce(mainId: string, { lines, branches, household }: ReturnType<typeof randomShopping>): number {
  const main = branches.find((b) => b.id === mainId)!;
  const whole = priceBasket(main, lines, household, NOW);
  const sold = lines.filter((l) => whole.lines.some((p) => p.lineId === l.id));
  let best = whole.finalTotal;
  for (const other of branches) {
    if (other === main) continue;
    for (let mask = 1; mask < 2 ** sold.length - 1; mask++) {
      const second = priceBasket(other, sold.filter((_, i) => mask & (1 << i)), household, NOW);
      if (second.missing.length) continue;
      const first = priceBasket(main, sold.filter((_, i) => !(mask & (1 << i))), household, NOW);
      let secondTotal = second.finalTotal;
      if (other.chain === main.chain) {
        const benefits = household.benefits.map((b) => {
          const used = (first.benefits.find((x) => x.id === b.id)?.amount ?? 0) / 100;
          return b.monthlyCap ? { ...b, monthlyCap: { amount: b.monthlyCap.amount, used: b.monthlyCap.used + used } } : b;
        });
        secondTotal = priceBasket(other, sold.filter((_, i) => mask & (1 << i)), { ...household, benefits }, NOW).finalTotal;
      }
      best = Math.min(best, first.finalTotal + secondTotal);
    }
  }
  return best;
}
