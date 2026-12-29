import { amountOf, buildBranch, Picked, priceLines, readShelves, type Branch, type LinePrice } from './branch.ts';
import { before, takesSeveral } from './deals.ts';
import { bestSplit, type Found } from './split.ts';
import { toAgorot, type Agorot } from './money.ts';
import type { Advice, Basket, BranchOffer, Hint, Household, Line, OwnSplit, RankedBranch, Request, Split } from './types.ts';

/** An extra unit is worth mentioning when it adds no more than this, and no more than a quarter of its price. */
const HINT_MOST: Agorot = 100;

function pricedLines(picked: Picked): LinePrice[] {
  const level = picked.branch.levels[picked.level()]!;
  return level.groups
    .flatMap((group) => priceLines(picked.branch, level, group.pools, group.lines.filter((line) => picked.has[line])))
    .sort((a, b) => a.line - b.line);
}

function hintsFor(picked: Picked, prices: LinePrice[], lines: Line[], usedNow?: Agorot[]): Hint[] {
  const { shelf, amounts } = picked.branch;
  const chosen = prices.map((p) => p.line);
  const total = picked.final(usedNow);
  const hints: Hint[] = [];
  for (const old of prices) {
    if (!shelf.options[old.line]!.some((product) => !product.byWeight && product.deals.some(takesSeveral))) continue;
    const more = new Picked(buildBranch(shelf, amounts.map((n, line) => (line === old.line ? n + 1 : n))), chosen);
    const now = pricedLines(more).find((p) => p.line === old.line)!;
    if (!now.deal || !takesSeveral(now.deal) || (now.deal === old.deal && now.times <= old.times)) continue;
    const change = more.final(usedNow) - total;
    if (change <= Math.min(HINT_MOST, now.product.price / 4)) {
      hints.push({ lineId: lines[old.line]!.id, code: now.product.code, promoId: now.deal.id, addUnits: 1, change });
    }
  }
  return hints;
}

/** `listed` are the lines this basket answers for: those it lacks are reported as missing. */
function toBasket(picked: Picked, lines: Line[], listed: number[], usedNow?: Agorot[]): Basket {
  const { shelf, amounts } = picked.branch;
  const prices = pricedLines(picked);
  const shelfTotal = prices.reduce((sum, p) => sum + p.price, 0);
  const benefits = picked.benefits(usedNow)
    .map((amount, i) => ({ id: shelf.benefits[i]!.id, amount, shownOn: shelf.benefits[i]!.shownOn }))
    .filter((benefit) => benefit.amount > 0);
  const receiptTotal = benefits.reduce((left, b) => (b.shownOn === 'receipt' ? left - b.amount : left), shelfTotal);
  return {
    branchId: shelf.id,
    chain: shelf.chain,
    lines: prices.map(({ line, product, regular, price, deal }) => ({
      lineId: lines[line]!.id, code: product.code, amount: amounts[line]!, regular, price, promoId: deal?.id ?? null,
    })),
    missing: listed.filter((line) => !shelf.options[line]!.length).map((line) => ({ lineId: lines[line]!.id, reason: shelf.reasons[line]! })),
    shelfTotal,
    receiptTotal,
    finalTotal: benefits.reduce((left, b) => (b.shownOn === 'card' ? left - b.amount : left), receiptTotal),
    benefits,
    hints: hintsFor(picked, prices, lines, usedNow),
  };
}

function checkIds(ids: string[], what: string): void {
  if (new Set(ids).size < ids.length) throw new RangeError(`Two ${what} have the same id`);
}

const soldAt = (branch: Branch): number[] => branch.shelf.options.flatMap((options, line) => (options.length ? [line] : []));

/** What the lines cost at one branch. */
export function priceBasket(offer: BranchOffer, lines: Line[], household: Household, now: string): Basket {
  checkIds(lines.map((line) => line.id), 'lines');
  const branch = buildBranch(readShelves([offer], lines, household, now)[0]!, lines.map(amountOf));
  return toBasket(new Picked(branch, soldAt(branch)), lines, lines.map((_, i) => i));
}

/** What it costs to buy `moved` at the second branch and the rest at the main one. */
export function priceSplit(offers: { main: BranchOffer; second: BranchOffer }, lines: Line[], moved: string[], household: Household, now: string): OwnSplit {
  checkIds(lines.map((line) => line.id), 'lines');
  const amounts = lines.map(amountOf);
  const [main, second] = readShelves([offers.main, offers.second], lines, household, now).map((shelf) => buildBranch(shelf, amounts)) as [Branch, Branch];
  const single = new Picked(main, soldAt(main));
  const sold = new Set(soldAt(second));
  const there = lines.flatMap(({ id }, line) => (moved.includes(id) && sold.has(line) ? [line] : []));
  const split = toSplit(main, { branch: second, moved: there }, lines, single.final());
  // What the main shop lacks would count against the split, although it is more shopping and not dearer shopping.
  const both = there.filter((line) => single.has[line]);
  const saving = both.length === there.length ? split.saving : toSplit(main, { branch: second, moved: both }, lines, single.final()).saving;
  return { ...split, saving, single: toBasket(single, lines, lines.map((_, i) => i)) };
}

/** Where to buy the whole list, and whether a second trip is worth it. */
export function whereToShop({ lines, fixedLines = [], branches, household, threshold, preferWhole, now }: Request): Advice {
  checkIds([...lines, ...fixedLines].map((line) => line.id), 'lines');
  checkIds(branches.map((branch) => branch.id), 'branches');
  const amounts = lines.map(amountOf);
  const everyLine = lines.map((_, i) => i);
  const ready = readShelves(branches, lines, household, now)
    .map((shelf) => buildBranch(shelf, amounts))
    .sort((a, b) => before(a.shelf.id, b.shelf.id));

  // A branch that lacks a line is charged the highest price the line has at any branch that sells it. The lowest or
  // the usual price would let an expensive branch look better for not having it.
  const estimate = everyLine.map((line) => Math.max(0, ...ready.map((b) => b.levels[0]!.alone[line]!).filter(Number.isFinite)));
  const soldNowhere = everyLine.filter((line) => !ready.some((b) => b.shelf.options[line]!.length));

  const ranked = ready.map((branch) => {
    const picked = new Picked(branch, soldAt(branch));
    const missing = everyLine.filter((line) => !picked.has[line]);
    const finalTotal = picked.final();
    const row: RankedBranch = {
      branchId: branch.shelf.id,
      finalTotal,
      comparedTotal: missing.reduce((sum, line) => sum + estimate[line]!, finalTotal),
      missing: missing.length,
      missingLineIds: missing.map((line) => lines[line]!.id),
    };
    return { branch, picked, row };
  }).sort((a, b) => a.row.comparedTotal - b.row.comparedTotal || a.row.missing - b.row.missing || before(a.row.branchId, b.row.branchId));

  // What a partial branch lacks is unknown rather than not sold, so with a gap it isn't put before the others.
  const partial = new Set(branches.flatMap((branch) => (branch.partial ? [branch.id] : [])));
  const whole = ranked.filter(({ row }) => !partial.has(row.branchId) || row.missing <= soldNowhere.length);
  const sells = ({ picked }: (typeof ranked)[number]) => picked.count > 0;
  // Only a branch that sells something can be the main shop.
  const usable = whole.some(sells) ? whole.filter(sells) : ranked.filter(sells);
  const fewest = Math.min(...usable.map(({ row }) => row.missing));
  const main = usable.find(({ row }) => !preferWhole || row.missing === fewest);
  const advice: Advice = {
    single: main ? toBasket(main.picked, lines, everyLine) : null,
    split: null,
    ranking: (whole.some(sells) ? whole : ranked).map(({ row }) => row),
    soldNowhere: soldNowhere.map((line) => lines[line]!.id),
    fixedLines,
  };
  if (!main) return advice;

  // Only lines the main shop sells are moved, so the saving compares the same shopping both ways.
  // Nothing saves more than the whole basket costs, so a threshold above that means "never" and there is nothing to search.
  const best = main.row.finalTotal < toAgorot(threshold) ? null
    : bestSplit(main.branch, ranked.filter((r) => r !== main).map((r) => r.branch));
  if (best && main.row.finalTotal - best.total >= toAgorot(threshold)) advice.split = toSplit(main.branch, best, lines, main.row.finalTotal);
  return advice;
}

function toSplit(main: Branch, { branch, moved }: Pick<Found, 'moved'> & { branch: Branch }, lines: Line[], unsplit: Agorot): Split {
  const gone = new Set(moved);
  const here = new Picked(main, soldAt(main).filter((line) => !gone.has(line)));
  const usedNow = main.shelf.chain === branch.shelf.chain ? here.benefits() : undefined;
  const stay = toBasket(here, lines, lines.flatMap((_, line) => (gone.has(line) ? [] : [line])));
  const second = toBasket(new Picked(branch, moved), lines, moved, usedNow);
  return {
    main: stay,
    second,
    movedLineIds: moved.map((line) => lines[line]!.id),
    saving: unsplit - stay.finalTotal - second.finalTotal,
  };
}
