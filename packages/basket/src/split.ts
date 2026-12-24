// Which lines are worth moving to a second branch. Lines can't be judged one by one: moving one can break a promotion
// or drop a basket below a benefit's minimum. A short list is solved exactly, by trying every subset. With 100 lines
// that is out of the question, so a longer one goes through a local search. It starts from several guesses, one for each
// combination of basket sizes worth reaching at the two branches, and improves them by moving single lines, whole groups
// and pairs, always with both totals exact. So a saving it returns is always real; what can happen is that a slightly
// better one exists. `tests/quality.ts` measures how often and by how much.
import type { Agorot } from './money.ts';
import { Picked, type Branch } from './branch.ts';

export type Found = { moved: number[]; total: Agorot };

/** Basket sizes at which something changes: promotions open, or a benefit starts. */
function targets(branch: Branch, most: Agorot): Agorot[] {
  const all = [0, ...branch.levels.map((level) => level.from), ...branch.shelf.benefits.map((b) => b.minPurchase)];
  return [...new Set(all)].filter((target) => target <= most).sort((a, b) => a - b);
}

/** Roughly what each line costs in a basket of that size. Only for choosing where to start. */
function guess(branch: Branch, target: Agorot): number[] {
  const level = branch.levels.findLast((l) => l.from <= target)!;
  return level.alone.map((cost, line) => {
    const code = level.product[line]?.code;
    let receipt = 1;
    let card = 1;
    for (const benefit of branch.shelf.benefits) {
      if (code === undefined || benefit.minPurchase > target || benefit.left <= 0 || benefit.excluded.has(code)) continue;
      const rate = 1 - benefit.basisPoints / 10000;
      if (benefit.shownOn === 'receipt') receipt *= rate;
      else card = Math.min(card, rate);
    }
    return cost * receipt * card;
  });
}

function reached(picked: Picked, target: Agorot): boolean {
  if (picked.totals[0]! < target) return false;
  const eligible = picked.eligible[picked.level()]!;
  return picked.branch.shelf.benefits.every((b, i) => b.minPurchase > target || eligible[i]! >= b.minPurchase);
}

type Search = { best(): Found; every(): void; quick(): void; full(): void; pairs(): void; movable: number };

/** Looks for lines to move from `main`, which starts with everything it sells, to `other`. */
function searchPair(main: Branch, other: Branch): Search | null {
  const sold = main.levels[0]!.product;
  const all = sold.flatMap((product, line) => (product ? [line] : []));
  const movable = all.filter((line) => other.levels[0]!.product[line]);
  if (!movable.length || all.length < 2) return null;

  const here = new Picked(main, all);
  const there = new Picked(other);
  const sameChain = main.shelf.chain === other.shelf.chain && main.shelf.benefits.length > 0;
  const unsplit = here.final();
  const unsplitShelf = here.totals[0]!;
  let best: Found = { moved: [], total: unsplit };

  const move = (line: number) => { here.toggle(line); there.toggle(line); };
  const moveAll = (lines: number[]) => { here.toggleAll(lines); there.toggleAll(lines); };
  const value = (): Agorot => {
    // A monthly cap is one for the whole chain, so the second purchase gets what the first one left.
    const total = here.final() + there.final(sameChain ? here.benefits() : undefined);
    // Moving everything isn't a second trip.
    if (here.count > 0 && (total < best.total || (total === best.total && there.count < best.moved.length))) {
      best = { moved: movable.filter((l) => there.has[l]), total };
    }
    return total;
  };

  const canMove = new Set(movable);
  const groups = new Map<string, number[]>();
  for (const branch of [main, other]) {
    for (const level of branch.levels) {
      for (const { lines } of level.groups) {
        const both = lines.filter((line) => canMove.has(line));
        if (both.length > 1) groups.set(both.join(), both);
      }
    }
  }

  const improve = (start: Agorot): void => {
    let total = start;
    const attempt = (lines: number[]): boolean => {
      if (!lines.length) return false;
      moveAll(lines);
      const next = value();
      if (next < total) { total = next; return true; }
      moveAll(lines);
      return false;
    };
    for (let better = true; better;) {
      better = false;
      for (const line of movable) better = attempt([line]) || better;
      for (const lines of groups.values()) {
        better = attempt(lines.filter((line) => !there.has[line])) || better;
        better = attempt(lines.filter((line) => there.has[line])) || better;
      }
    }
  };

  const show = (lines: number[]) => {
    const wanted = new Set(lines);
    moveAll(movable.filter((line) => there.has[line] !== wanted.has(line)));
  };

  let starts: { lines: number[]; total: Agorot }[] | null = null;
  const findStarts = () => {
    if (starts) return starts;
    const found = new Map<string, { lines: number[]; total: Agorot }>();
    const targetsHere = targets(main, unsplitShelf);
    const costsHere = targetsHere.map((target) => guess(main, target));
    for (const targetThere of targets(other, new Picked(other, movable).totals[0]!)) {
      const costThere = guess(other, targetThere);
      targetsHere.forEach((targetHere, t) => {
        const costHere = costsHere[t]!;
        const gain = (line: number) => costHere[line]! - costThere[line]!;
        moveAll(movable.filter((line) => there.has[line] !== gain(line) > 0));
        let total = value();
        if (targetThere > 0 && !reached(there, targetThere)) {
          const cheapest = movable.filter((l) => !there.has[l]).sort((a, b) => gain(b) / costThere[b]! - gain(a) / costThere[a]! || a - b);
          for (const line of cheapest) { if (reached(there, targetThere)) break; move(line); total = value(); }
        }
        if (targetHere > 0 && !reached(here, targetHere)) {
          const cheapest = movable.filter((l) => there.has[l]).sort((a, b) => gain(a) / costHere[a]! - gain(b) / costHere[b]! || a - b);
          for (const line of cheapest) { if (reached(here, targetHere)) break; move(line); total = value(); }
        }
        const lines = movable.filter((line) => there.has[line]);
        found.set(lines.join(), { lines, total });
      });
    }
    return (starts = [...found.values()].sort((a, b) => a.total - b.total));
  };

  return {
    movable: movable.length,
    best: () => best,
    // Each subset differs from the one before by a single line.
    every: () => {
      for (let i = 1; i < 2 ** movable.length; i++) { move(movable[31 - Math.clz32(i & -i)]!); value(); }
    },
    quick: () => { const [start] = findStarts(); show(start!.lines); improve(start!.total); },
    full: () => { for (const { lines, total } of findStarts().slice(1)) { show(lines); improve(total); } },
    // Around a minimum or a promotion, two lines may have to move at once.
    pairs: () => {
      for (let last = Infinity; best.total < last;) {
        last = best.total;
        show(best.moved);
        improve(last);
        const from = best.moved;
        show(from);
        for (let i = 0; i < movable.length; i++) {
          move(movable[i]!);
          for (let k = i + 1; k < movable.length; k++) { move(movable[k]!); value(); move(movable[k]!); }
          move(movable[i]!);
        }
      }
    },
  };
}

/**
 * `exact`: up to this many lines, try every subset. `quick`: how many lines times branches are searched at all, the most
 * promising branches first: all of them for 35 lines at 85 branches, and 30 branches for 100 lines. `full`, `pairs`: how
 * many of the best branches get the slower steps.
 */
export const EFFORT = { exact: 10, quick: 3000, full: 6, pairs: 3 };

/** What moving every line that is cheaper there would save, before anything that depends on the rest of the basket. */
function promise(main: Branch, other: Branch): Agorot {
  const [here, there] = [guess(main, Infinity), guess(other, Infinity)];
  const gift = Math.max(0, ...other.shelf.benefits.map((benefit) => benefit.amount));
  return here.reduce((sum, cost, line) => sum + (Number.isFinite(cost) ? Math.max(0, cost - there[line]!) : 0), gift);
}

/** The best second branch and what to move there; `others` in order of preference on a tie. Null when nothing saves. */
export function bestSplit(main: Branch, others: Branch[], effort = EFFORT): (Found & { branch: Branch }) | null {
  // Searching a long list at every one of dozens of branches takes a phone too long.
  const most = Math.ceil(effort.quick / main.amounts.length);
  const worth = others.length <= most ? others : others.map((branch) => ({ branch, saves: promise(main, branch) }))
    .sort((a, b) => b.saves - a.saves).slice(0, most).map(({ branch }) => branch);
  let searches = worth.flatMap((branch) => {
    const search = searchPair(main, branch);
    return search ? [{ branch, search }] : [];
  });
  const rank = () => {
    searches = searches
      .map((s) => ({ ...s, found: s.search.best() }))
      .sort((a, b) => a.found.total - b.found.total || a.found.moved.length - b.found.moved.length); // stable
  };
  const long = searches.filter(({ search }) => {
    if (search.movable > effort.exact) return true;
    search.every();
    return false;
  });
  for (const { search } of long) search.quick();
  rank();
  for (const { search } of searches.slice(0, effort.full)) if (search.movable > effort.exact) search.full();
  rank();
  for (const { search } of searches.slice(0, effort.pairs)) if (search.movable > effort.exact) search.pairs();
  rank();
  const [first] = searches;
  const found = first?.search.best();
  return found?.moved.length ? { ...found, branch: first!.branch } : null;
}
