// Speed on a large list: npm run bench --workspace @prismart/basket
import type { Offer } from '@prismart/prices';
import { whereToShop, type Request } from '../src/index.ts';
import { branch, code, item, line, NOW, promo, random } from './helpers.ts';

/**
 * 100 lines, 60 branches in 12 chains, and in every branch 8,000 products and 1,500 promotions: about two and a half for
 * each product. A small `spread` puts the whole list among a few products, so that most lines share promotions.
 */
export function largeRequest(seed = 1, { lines = 100, branches = 60, items = 8000, promos = 1500, spread = 8000 } = {}): Request {
  const r = random(seed);
  const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const usual = range(items).map(() => r.int(300, 5000));
  // "Any brand" means neighbours: similar products, often in the same promotions.
  const listed = range(lines).map((n) => {
    const first = r.int(1, spread);
    return line(`l${n}`, r.int(1, 4), range(r.chance(0.5) ? 1 : 8).map((i) => ((first + i) % items) + 1));
  });
  const offer = (): Offer => r.chance(0.3) ? { kind: 'percent', percent: r.int(5, 40) }
    : r.chance(0.3) ? { kind: 'more', qty: r.int(1, 2), get: 1, percent: r.pick([50, 100]) }
    : { kind: 'price', qty: r.int(1, 4), total: r.int(8, 60) };
  return {
    lines: listed,
    branches: range(branches).map((n) => branch(
      `s${n}`,
      range(items).filter(() => !r.chance(0.15)).map((p) => item(p, Math.round(usual[p - 1]! * (0.8 + r.next() * 0.4)) / 100)),
      range(promos).map((p) => {
        const first = r.int(1, items);
        return promo(`p${p}`, range(r.chance(0.01) ? 300 : r.int(1, 20)).map((i) => ((first + i) % items) + 1), offer(), {
          minBasket: r.chance(0.05) ? r.pick([100, 150, 200, 300]) : 0, clubs: r.chance(0.2) ? ['club'] : [],
        });
      }),
      `c${n % 12}`,
    )),
    household: {
      clubs: [{ chain: 'c1', club: 'club' }, { chain: 'c2', club: 'club' }],
      benefits: [
        { id: 'card', chain: 'c1', off: { percent: 7 }, monthlyCap: { amount: 100, used: 20 }, shownOn: 'card', excludedCodes: [code(1)] },
        { id: 'club', chain: 'c2', off: { percent: 5 }, minPurchase: 200, shownOn: 'receipt' },
        { id: 'gift', chain: 'c3', off: { amount: 30 }, minPurchase: 300, shownOn: 'receipt' },
      ],
    },
    threshold: 20,
    now: NOW,
  };
}

if (import.meta.main ?? process.argv[1]?.endsWith('bench.ts')) {
  for (const seed of [1, 2, 3]) {
    const request = largeRequest(seed);
    const times = Array.from({ length: 6 }, () => {
      const start = performance.now();
      whereToShop(request);
      return performance.now() - start;
    });
    const { single, split } = whereToShop(request);
    console.log(`Seed ${seed}: first run ${times[0]!.toFixed(0)} ms, then ${times.slice(1).map((t) => t.toFixed(0)).join(', ')} ms.`,
      `Total ${single!.finalTotal}, split saves ${split?.saving} by moving ${split?.movedLineIds.length} lines`);
  }
}
