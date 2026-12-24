// How far the search for longer lists is from the best, over many random short ones, where trying every subset gives the
// answer: node packages/basket/tests/quality.ts [count]
import { EFFORT } from '../src/split.ts';
import { applyDeal, toDeal } from '../src/deals.ts';
import { priceBasket, whereToShop } from '../src/index.ts';
import { branch, bruteForce, code, item, line, NOBODY, NOW, promo, random, randomShopping } from './helpers.ts';

EFFORT.exact = 0; // short lists too go through the search
const count = Number(process.argv[2] ?? 3000);
let splits = 0;
const gaps: { seed: number; gap: number; part: number }[] = [];
for (let seed = 1; seed <= count; seed++) {
  const shopping = randomShopping(seed);
  const { single, split } = whereToShop({ ...shopping, threshold: 0, now: NOW });
  if (!single) continue;
  const best = bruteForce(single.branchId, shopping);
  if (best < single.finalTotal) splits++;
  const gap = single.finalTotal - (split?.saving ?? 0) - best;
  if (gap < 0) throw new Error(`Seed ${seed}: better than the best, so one of the two is wrong`);
  if (gap > 0) gaps.push({ seed, gap, part: gap / single.finalTotal });
}
gaps.sort((a, b) => b.gap - a.gap);
console.log(`${count} shoppings, ${splits} with a saving, ${gaps.length} not the best`);
console.log('Largest gaps (agorot):', gaps.slice(0, 8).map((g) => `${g.gap} (${(g.part * 100).toFixed(1)}%, seed ${g.seed})`).join(', '));

// Which product takes which promotion is a second heuristic. Compare it with every assignment, on six products.
let dearer = 0;
let most = 0;
for (let seed = 1; seed <= count; seed++) {
  const r = random(seed);
  const prices = Array.from({ length: 6 }, () => r.int(200, 3000));
  const units = prices.map(() => r.int(1, 3));
  const promos = Array.from({ length: 4 }, (_, i) => promo(
    `p${i}`, [1, 2, 3, 4, 5, 6].filter(() => r.chance(0.5)),
    r.chance(0.3) ? { kind: 'more', qty: r.int(1, 2), get: 1, percent: r.pick([50, 100]) } : { kind: 'price', qty: r.int(2, 4), total: r.int(10, 60) },
  ));
  const deals = promos.map(toDeal);
  const lines = prices.map((_, i) => line(`l${i}`, units[i]!, [i + 1]));
  const ours = priceBasket(branch('a', prices.map((p, i) => item(i + 1, p / 100)), promos), lines, NOBODY, NOW).shelfTotal;
  const dearestFirst = prices.map((_, i) => i).sort((a, b) => prices[b]! - prices[a]!);
  let best = Infinity;
  for (let choice = 0; choice < 5 ** 6; choice++) {
    const taken = prices.map((_, i) => Math.floor(choice / 5 ** i) % 5); // 4: no promotion
    if (taken.some((d, i) => d < 4 && !promos[d]!.codes.includes(code(i + 1)))) continue;
    let total = 0;
    for (let d = 0; d < 5; d++) {
      const runs = dearestFirst.filter((i) => taken[i] === d).map((i) => ({ price: prices[i]!, units: units[i]! }));
      total += d < 4 ? applyDeal(deals[d]!, runs).total : runs.reduce((sum, run) => sum + run.price * run.units, 0);
    }
    best = Math.min(best, total);
  }
  if (ours < best) throw new Error(`Seed ${seed}: cheaper than any assignment`);
  if (ours > best) { dearer++; most = Math.max(most, (ours - best) / best); }
}
console.log(`Promotions: ${dearer} of ${count} baskets dearer than the best assignment, at most ${(most * 100).toFixed(1)}%`);
