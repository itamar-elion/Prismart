import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priceBasket, whereToShop, type Benefit, type BranchOffer, type Line, type Request } from '../src/index.ts';
import { amountOf, buildBranch, Picked, readShelves } from '../src/branch.ts';
import { bestSplit, EFFORT } from '../src/split.ts';
import { largeRequest } from './bench.ts';
import { branch, bruteForce, item, line, NOBODY, NOW, promo, randomShopping } from './helpers.ts';

const advise = (lines: Line[], branches: BranchOffer[], rest: Partial<Request> = {}) =>
  whereToShop({ lines, branches, household: NOBODY, threshold: 10, now: NOW, ...rest });
const two = [line('x', 1, [1]), line('y', 1, [2])];

test('the main shop has the lowest total after benefits', () => {
  const branches = [branch('a', [item(1, 50), item(2, 50)]), branch('b', [item(1, 51), item(2, 51)])];
  assert.equal(advise(two, branches).single!.branchId, 'a');
  const benefits: Benefit[] = [{ id: 'card', chain: 'b', off: { percent: 7 }, shownOn: 'card' }];
  assert.equal(advise(two, branches, { household: { clubs: [], benefits } }).single!.branchId, 'b');
});

test('a branch does not win by lacking a product', () => {
  const advice = advise(two, [branch('a', [item(1, 10), item(2, 40)]), branch('b', [item(1, 9)]), branch('c', [item(1, 10), item(2, 45)])]);
  assert.equal(advice.single!.branchId, 'a');
  assert.deepEqual(advice.ranking, [
    { branchId: 'a', finalTotal: 5000, comparedTotal: 5000, missing: 0, missingLineIds: [] },
    { branchId: 'b', finalTotal: 900, comparedTotal: 5400, missing: 1, missingLineIds: ['y'] },
    { branchId: 'c', finalTotal: 5500, comparedTotal: 5500, missing: 0, missingLineIds: [] },
  ]);
});

test('a branch can still win without a cheap product, and says it is missing', () => {
  const advice = advise(two, [branch('a', [item(1, 90), item(2, 5)]), branch('b', [item(1, 60)])]);
  assert.equal(advice.single!.branchId, 'b');
  assert.deepEqual(advice.single!.missing, [{ lineId: 'y', reason: 'notSold' }]);
  assert.equal(advice.split, null);
});

test('a line no branch sells is reported and does not matter; an empty branch is never the main shop', () => {
  const advice = advise([...two, line('z', 1, [9])], [branch('a', []), branch('b', [item(1, 5), item(2, 5)])]);
  assert.equal(advice.single!.branchId, 'b');
  assert.deepEqual(advice.soldNowhere, ['z']);
  assert.equal(advise(two, [branch('a', [])]).single, null);
  assert.equal(advise(two, []).single, null);
});

test('a second trip is suggested from the threshold up', () => {
  const branches = [branch('a', [item(1, 50), item(2, 40)]), branch('b', [item(1, 90), item(2, 25)])];
  const { single, split } = advise(two, branches, { threshold: 15 });
  assert.equal(single!.finalTotal, 9000);
  assert.deepEqual(split!.movedLineIds, ['y']);
  assert.deepEqual([split!.main.finalTotal, split!.second.finalTotal, split!.saving], [5000, 2500, 1500]);
  assert.equal(advise(two, branches, { threshold: 15.01 }).split, null);
});

test('no saving is no second trip, even with a threshold of zero', () => {
  const branches = [branch('a', [item(1, 5), item(2, 5)]), branch('b', [item(1, 5), item(2, 5)])];
  const advice = advise(two, branches, { threshold: 0 });
  assert.equal(advice.single!.branchId, 'a');
  assert.equal(advice.split, null);
});

test('the promotion a move would break counts against it', () => {
  const together = promo('p', [1, 2], { kind: 'price', qty: 2, total: 60 });
  const branches = [branch('a', [item(1, 50), item(2, 40)], [together]), branch('b', [item(1, 90), item(2, 25)])];
  assert.equal(advise(two, branches).split, null);
});

test('lines move together to complete a promotion or reach a minimum', () => {
  const lines = [line('x', 1, [1]), line('y', 1, [2]), line('z', 1, [3])];
  const main = branch('a', [item(1, 100), item(2, 30), item(3, 30)]);
  const deal = promo('p', [2, 3], { kind: 'price', qty: 2, total: 40 });
  assert.deepEqual(advise(lines, [main, branch('b', [item(1, 200), item(2, 31), item(3, 31)], [deal])]).split!.movedLineIds, ['y', 'z']);
  const benefits: Benefit[] = [{ id: 'gift', chain: 'b', off: { amount: 20 }, minPurchase: 60, shownOn: 'receipt' }];
  const split = advise(lines, [main, branch('b', [item(1, 200), item(2, 31), item(3, 31)])], { household: { clubs: [], benefits } }).split!;
  assert.deepEqual([split.movedLineIds, split.saving], [['y', 'z'], 1800]);
});

test('two branches of one chain share the monthly cap', () => {
  const benefits: Benefit[] = [{ id: 'card', chain: 'k', off: { percent: 10 }, monthlyCap: { amount: 12, used: 0 }, shownOn: 'card' }];
  const branches = [branch('a', [item(1, 100), item(2, 100)], [], 'k'), branch('b', [item(1, 200), item(2, 60)], [], 'k')];
  const split = advise(two, branches, { household: { clubs: [], benefits } }).split!;
  assert.deepEqual([split.main.finalTotal, split.second.finalTotal], [9000, 5800]);
});

test('fixed lines come back as they were, and are not priced', () => {
  const fixedLines = [{ id: 'veg', shop: 'market' }];
  const advice = advise(two, [branch('a', [item(1, 5), item(2, 5)])], { fixedLines });
  assert.deepEqual(advice.fixedLines, fixedLines);
  assert.deepEqual(advice.single!.lines.map((l) => l.lineId), ['x', 'y']);
});

test('the order of the branches does not change the answer', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const shopping = randomShopping(seed);
    const request = { ...shopping, threshold: 0, now: NOW };
    assert.deepEqual(whereToShop({ ...request, branches: [...shopping.branches].reverse() }), whereToShop(request));
  }
});

/** Every number in the advice, worked out again from its own lines. */
function checkTotals(seed: number) {
  const shopping = randomShopping(seed);
  const advice = whereToShop({ ...shopping, threshold: 0, now: NOW });
  const { single, split } = advice;
  if (!single) return { advice, shopping };
  for (const basket of [single, ...(split ? [split.main, split.second] : [])]) {
    assert.equal(basket.shelfTotal, basket.lines.reduce((sum, l) => sum + l.price, 0));
    assert.equal(basket.finalTotal, basket.benefits.reduce((left, b) => left - b.amount, basket.shelfTotal));
    for (const value of [basket.shelfTotal, basket.receiptTotal, basket.finalTotal, ...basket.lines.map((l) => l.price)]) {
      assert.ok(Number.isInteger(value) && value >= 0);
    }
  }
  if (split) {
    assert.equal(split.saving, single.finalTotal - split.main.finalTotal - split.second.finalTotal);
    assert.deepEqual([...split.main.lines, ...split.second.lines].map((l) => l.lineId).sort(), single.lines.map((l) => l.lineId).sort());
    const stayed = shopping.lines.filter((l) => !split.movedLineIds.includes(l.id));
    const branchOf = (id: string) => shopping.branches.find((b) => b.id === id)!;
    assert.deepEqual(priceBasket(branchOf(single.branchId), stayed, shopping.household, NOW), split.main);
  }
  return { advice, shopping };
}

test('a short list gets the best split there is', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const { advice: { single, split }, shopping } = checkTotals(seed);
    if (single) assert.equal(single.finalTotal - (split?.saving ?? 0), bruteForce(single.branchId, shopping), `seed ${seed}`);
  }
});

test('the search for longer lists is almost always the best too, and never claims too much', (t) => {
  const { exact } = EFFORT;
  t.after(() => { EFFORT.exact = exact; });
  EFFORT.exact = 0;
  let missed = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const { advice: { single, split }, shopping } = checkTotals(seed);
    if (!single) continue;
    const gap = single.finalTotal - (split?.saving ?? 0) - bruteForce(single.branchId, shopping);
    assert.ok(gap >= 0, `seed ${seed}`);
    if (gap > 0) missed++;
  }
  assert.ok(missed <= 8, `${missed} of 400 were not the best`);
});

test('100 lines at 60 branches', () => {
  const request = largeRequest();
  const start = performance.now();
  const { split } = whereToShop(request);
  assert.ok(split!.saving > 0);
  assert.ok(performance.now() - start < 5000); // far above the real time, for a busy machine; `npm run bench` measures it
});

test('changing many lines at once gives what changing them one by one gives', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { lines, branches, household } = randomShopping(seed);
    for (const shelf of readShelves(branches, lines, household, NOW)) {
      const built = buildBranch(shelf, lines.map(amountOf));
      const sold = shelf.options.flatMap((options, i) => (options.length ? [i] : []));
      const [one, many] = [new Picked(built), new Picked(built, sold)];
      for (const i of sold) one.toggle(i);
      const state = ({ has, count, totals, eligible }: Picked) => ({ has, count, totals, eligible });
      assert.deepEqual(state(many), state(one), `seed ${seed}`);
      const some = sold.filter((i) => i % 2);
      for (const i of some) one.toggle(i);
      many.toggleAll(some);
      assert.deepEqual(state(many), state(one), `seed ${seed}`);
    }
  }
});

test('with too many branches to search, the promising ones are searched, a fixed discount included', () => {
  const many = [line('x', 1, [1]), line('y', 1, [2])];
  const plain = Array.from({ length: 8 }, (_, n) => branch(`p${n}`, [item(1, 60), item(2, 45 - n / 10)]));
  const branches = [branch('main', [item(1, 50), item(2, 45)]), ...plain, branch('gift', [item(1, 60), item(2, 45)])];
  const household = { clubs: [], benefits: [{ id: 'g', chain: 'gift', off: { amount: 20 }, shownOn: 'receipt' as const }] };
  const [main, ...others] = readShelves(branches, many, household, NOW).map((shelf) => buildBranch(shelf, many.map(amountOf)));
  const found = bestSplit(main!, others, { ...EFFORT, quick: 4 }); // two branches for two lines
  assert.equal(found!.branch.shelf.id, 'gift');
  assert.equal(found!.total, 50_00 + 25_00);
});
