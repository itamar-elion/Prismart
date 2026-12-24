// One branch, read into the few products that matter to this list, with the parts of the price that don't depend on
// which lines are bought there worked out ahead. The split search prices thousands of baskets, so this is what keeps
// it fast: a line's price depends only on the lines it can share a promotion with (its group).
import { benefitAmounts, benefitsAt, type CompiledBenefit } from './benefits.ts';
import { applyAlone, applyDeal, before, isShared, toDeal, totalTogether, usable, type Deal } from './deals.ts';
import { allocate, byWeight, share, toAgorot, type Agorot } from './money.ts';
import type { BranchOffer, Household, Line, MissingLine } from './types.ts';

type Product = { code: string; price: Agorot; byWeight: boolean; deals: Deal[] };

/** The products each line accepts at a branch, whatever the quantities. */
export type Shelf = { id: string; chain: string; options: Product[][]; reasons: MissingLine['reason'][]; benefits: CompiledBenefit[] };

const plain = (code: string) => code.trim().replace(/^0+/, '');

/** Units, or grams. */
export function amountOf(line: Line): number {
  if (!(line.quantity > 0) || !Number.isFinite(line.quantity)) throw new RangeError(`Line ${line.id}: quantity must be above zero`);
  return line.byWeight ? Math.max(1, Math.round(line.quantity * 1000)) : Math.ceil(line.quantity);
}

export function readShelves(branches: BranchOffer[], lines: Line[], household: Household, now: string): Shelf[] {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(now)) throw new RangeError('now must be Israel local time, YYYY-MM-DDTHH:MM');
  const minute = now.slice(0, 16);
  const barcodes = lines.map((line) => line.barcodes.map(plain));
  const anyBarcode = new Set(barcodes.flat());

  return branches.map((branch) => {
    const ownCodes = lines.map((line) => (line.chainCodes?.[branch.chain] ?? []).map(plain));
    const anyOwn = new Set(ownCodes.flat());
    const shared = new Map<string, Product>();
    const own = new Map<string, Product>();
    for (const item of branch.items) {
      const byBarcode = item.barcode !== null && anyBarcode.has(item.barcode);
      const byCode = anyOwn.has(item.code);
      if (!byBarcode && !byCode) continue;
      const product: Product = { code: item.code, price: toAgorot(item.price), byWeight: item.weighted, deals: [] };
      if (product.price <= 0) continue;
      if (byBarcode) shared.set(item.barcode!, product);
      if (byCode) own.set(item.code, product);
    }

    const clubs = new Set(household.clubs.filter((c) => c.chain === branch.chain).map((c) => c.club.trim()));
    const found = new Map([...shared.values(), ...own.values()].map((product) => [product.code, product]));
    for (const promo of found.size ? branch.promos : []) {
      if (!usable(promo, clubs, minute)) continue;
      let deal: Deal | undefined;
      for (const code of promo.codes) {
        const product = found.get(code);
        if (!product) continue;
        deal ??= toDeal(promo);
        // The files leave out deals by weight, so only a percentage can be meant for a product sold by weight. Nor
        // do they say whether a limit on it is in kilograms.
        if (!product.byWeight || (deal.offer.kind === 'percent' && deal.limit === Infinity)) product.deals.push(deal);
      }
    }
    for (const product of found.values()) product.deals.sort((a, b) => before(a.id, b.id));

    const reasons: MissingLine['reason'][] = [];
    const options = lines.map((line, i) => {
      const all = new Set<Product>();
      for (const code of barcodes[i]!) if (shared.has(code)) all.add(shared.get(code)!);
      for (const code of ownCodes[i]!) if (own.has(code)) all.add(own.get(code)!);
      const fit = [...all].filter((product) => product.byWeight === Boolean(line.byWeight));
      reasons.push(all.size > fit.length ? 'otherMeasure' : 'notSold');
      return fit.sort((a, b) => a.price - b.price || before(a.code, b.code));
    });
    return { id: branch.id, chain: branch.chain, options, reasons, benefits: benefitsAt(branch.chain, household.benefits) };
  });
}

type GroupCost = { total: Agorot; eligible: Agorot[] };
/** Lines that can affect each other's price: the same product, or products that complete one promotion together. */
type Group = { lines: number[]; pools: Deal[]; known: Map<number | string, GroupCost> };

/** The prices once the basket has reached `from`, which opens the promotions that ask for it. */
export type Level = {
  from: Agorot;
  product: (Product | null)[];
  /** Each line's price when bought by itself. */
  alone: Agorot[];
  groupOf: number[];
  groups: Group[];
};

export type Branch = { shelf: Shelf; amounts: number[]; levels: Level[] };

type Own = { cost: Agorot; deal: Deal | null; times: number };

/** One product by itself, with its best promotion among those open at this level, but for those in `without`. */
function best(product: Product, amount: number, from: Agorot, without: readonly Deal[] = []): Own {
  const regular = product.byWeight ? byWeight(product.price, amount) : product.price * amount;
  let own: Own = { cost: regular, deal: null, times: 0 };
  for (const deal of product.deals) {
    if (deal.minBasket > from || without.includes(deal)) continue;
    const result = !product.byWeight ? applyAlone(deal, product.price, amount)
      : deal.offer.kind === 'percent' ? { total: regular - share(regular, deal.offer.off), times: 1 } : null;
    if (result && result.total < own.cost) own = { cost: result.total, deal, times: result.times };
  }
  return own;
}

export function buildBranch(shelf: Shelf, amounts: number[]): Branch {
  const thresholds = new Set<Agorot>([0]);
  for (const options of shelf.options) for (const { deals } of options) for (const deal of deals) thresholds.add(deal.minBasket);
  const levels: Level[] = [];
  for (const from of [...thresholds].sort((a, b) => a - b)) levels.push(buildLevel(shelf, amounts, from, levels.at(-1)));
  return { shelf, amounts, levels };
}

function buildLevel(shelf: Shelf, amounts: number[], from: Agorot, lower: Level | undefined): Level {
  // Most lines have no promotion that opens here, and stay as they were a level below.
  const opens = shelf.options.map((options) => !lower || options.some((o) => o.deals.some((d) => d.minBasket > lower.from && d.minBasket <= from)));
  const alone: Agorot[] = [];
  const product = shelf.options.map((options, line) => {
    if (lower && !opens[line]) { alone.push(lower.alone[line]!); return lower.product[line]!; }
    let chosen: Product | null = null;
    let cost = Infinity;
    for (const option of options) {
      const own = best(option, amounts[line]!, from).cost;
      if (own < cost) { chosen = option; cost = own; }
    }
    alone.push(cost);
    return chosen;
  });

  // Join the lines of each product, then the products of each promotion that they complete together or share the limit of.
  const parent = product.map((_, line) => line);
  const root = (line: number): number => (parent[line] === line ? line : (parent[line] = root(parent[line]!)));
  const firstOf = new Map<Product, number>();
  const takers = new Map<Deal, number[]>();
  product.forEach((p, line) => {
    if (!p) return;
    const first = firstOf.get(p);
    if (first !== undefined) { parent[root(line)] = root(first); return; }
    firstOf.set(p, line);
    for (const deal of p.deals) {
      if (deal.minBasket <= from && isShared(deal)) takers.set(deal, [...(takers.get(deal) ?? []), line]);
    }
  });
  const pools = [...takers].filter(([, lines]) => lines.length > 1);
  for (const [, lines] of pools) for (const line of lines) parent[root(line)] = root(lines[0]!);

  const groups: Group[] = [];
  const groupAt = new Map<number, number>();
  const groupOf = product.map((p, line) => {
    if (!p) return -1;
    const top = root(line);
    if (!groupAt.has(top)) { groupAt.set(top, groups.length); groups.push({ lines: [], pools: [], known: new Map() }); }
    groups[groupAt.get(top)!]!.lines.push(line);
    return groupAt.get(top)!;
  });
  for (const [deal, lines] of pools) groups[groupOf[lines[0]!]!]!.pools.push(deal);
  groups.forEach((group, at) => {
    group.pools.sort((a, b) => before(a.id, b.id));
    const same = lower?.groups[lower.groupOf[group.lines[0]!]!];
    if (same && same.lines.length === group.lines.length && group.lines.every((line, i) => line === same.lines[i] && !opens[line])) groups[at] = same;
  });
  return { from, product, alone, groupOf, groups };
}

export type LinePrice = { line: number; product: Product; regular: Agorot; price: Agorot; deal: Deal | null; times: number };

type Entry = Own & { product: Product; amount: number };

/** Up to this many ways to divide the products between promotions, all are tried. */
const EVERY_WAY = 100;

/**
 * Lets products complete promotions together. Every product takes one promotion, and may as well take its own best
 * alone. A few products are divided in the best way there is. With more, it starts from each one's own best; then, while
 * the total goes down, the products of a promotion join in it, or one product changes its promotion.
 * `entries` go from the dearest product to the cheapest, and are updated in place.
 */
function shareDeals(entries: Entry[], pools: Deal[]): void {
  const covers = pools.map((deal) => entries.map((entry) => entry.product.deals.includes(deal)));
  const open = pools.map((_, d) => d).filter((d) => covers[d]!.filter(Boolean).length > 1);
  let taken = entries.map(() => -1); // -1: its own best, alone
  const prices = entries.map((entry) => entry.product.price);
  const units = entries.map((entry) => entry.amount);
  const costUnder = (taking: number[], d: number): Agorot => {
    if (d >= 0) return totalTogether(pools[d]!, prices, units, taking, d);
    let sum = 0;
    for (let i = 0; i < taking.length; i++) if (taking[i] === d) sum += entries[i]!.cost;
    return sum;
  };
  const choices = entries.map((_, i) => [-1, ...open.filter((d) => covers[d]![i])]);
  const settle = () => {
    for (const d of open) {
      const members = entries.filter((_, i) => taken[i] === d);
      if (!members.length) continue;
      const result = applyDeal(pools[d]!, members.map(({ product, amount }) => ({ price: product.price, units: amount })));
      members.forEach((member, i) => Object.assign(member, { cost: result.costs[i], deal: pools[d], times: result.times }));
    }
  };

  if (choices.reduce((product, own) => product * own.length, 1) <= EVERY_WAY) {
    let least = Infinity;
    const taking = [...taken];
    const assign = (i: number) => {
      if (i < entries.length) {
        for (const d of choices[i]!) { taking[i] = d; assign(i + 1); }
        return;
      }
      let total = costUnder(taking, -1);
      for (const d of open) total += costUnder(taking, d);
      if (total < least) { least = total; taken = [...taking]; }
    };
    assign(0);
    return settle();
  }

  const costs = new Map([-1, ...open].map((d) => [d, costUnder(taken, d)]));
  /** What changes when products move from `taken` to `next`. */
  const change = (next: number[]): Agorot => {
    let sum = 0;
    const touched: number[] = [];
    for (let i = 0; i < next.length; i++) {
      if (next[i] === taken[i]) continue;
      for (const d of [next[i]!, taken[i]!]) {
        if (touched.includes(d)) continue;
        touched.push(d);
        sum += costUnder(next, d) - costs.get(d)!;
      }
    }
    return sum;
  };
  const take = (next: number[]) => {
    taken = next;
    for (const d of costs.keys()) costs.set(d, costUnder(taken, d));
  };
  for (;;) {
    let chosen: number[] | null = null;
    let gain = 0;
    const consider = (next: number[]): number => {
      const saved = -change(next);
      if (saved > gain) { chosen = next; gain = saved; }
      return saved;
    };
    for (const d of open) {
      // Everyone it covers joins; then whoever does better where it was, stays there.
      let next = taken.map((t, i) => (covers[d]![i] ? d : t));
      let saved = consider(next);
      for (let i = 0; i < entries.length; i++) {
        if (taken[i] === d || !covers[d]![i]) continue;
        const without = next.with(i, taken[i]!);
        const savedWithout = consider(without);
        if (savedWithout > saved) { next = without; saved = savedWithout; }
      }
    }
    if (!chosen) {
      for (let i = 0; i < entries.length; i++) {
        for (const d of choices[i]!) if (d !== taken[i]) consider(taken.with(i, d));
      }
    }
    if (!chosen) break;
    take(chosen);
  }
  settle();
}

/** Prices lines of one group bought together. */
export function priceLines(branch: Branch, level: Level, pools: Deal[], lines: number[]): LinePrice[] {
  const byProduct = new Map<Product, number[]>();
  for (const line of lines) {
    const product = level.product[line]!;
    const same = byProduct.get(product);
    if (same) same.push(line);
    else byProduct.set(product, [line]);
  }
  // Two products can't each use up the same limit, so such a promotion is only given out in `shareDeals`.
  const limited = pools.filter((deal) => deal.limit < Infinity && [...byProduct.keys()].filter((product) => product.deals.includes(deal)).length > 1);
  const entries = [...byProduct].map(([product, own]) => {
    const amount = own.reduce((sum, line) => sum + branch.amounts[line]!, 0);
    return { product, lines: own, amount, ...best(product, amount, level.from, limited) };
  }).sort((a, b) => b.product.price - a.product.price || before(a.product.code, b.product.code));

  if (pools.length && entries.length > 1) shareDeals(entries, pools);

  return entries.flatMap(({ product, lines: own, cost, deal, times }) => {
    const parts = allocate(cost, own.map((line) => branch.amounts[line]!));
    return own.map((line, i) => {
      const amount = branch.amounts[line]!;
      const regular = product.byWeight ? byWeight(product.price, amount) : product.price * amount;
      return { line, product, regular, price: parts[i]!, deal, times };
    });
  });
}

const NOTHING: GroupCost = { total: 0, eligible: [] };

/** Lines being bought at a branch. Adding or taking away one line updates only its group, at every level. */
export class Picked {
  readonly branch: Branch;
  readonly has: boolean[];
  readonly totals: Agorot[];
  readonly eligible: Agorot[][];
  count = 0;
  private readonly now: GroupCost[][];

  constructor(branch: Branch, lines: Iterable<number> = []) {
    this.branch = branch;
    this.has = branch.amounts.map(() => false);
    this.totals = branch.levels.map(() => 0);
    this.eligible = branch.levels.map(() => branch.shelf.benefits.map(() => 0));
    this.now = branch.levels.map((level) => level.groups.map(() => NOTHING));
    this.toggleAll([...lines]);
  }

  toggle(line: number): void {
    this.has[line] = !this.has[line];
    this.count += this.has[line] ? 1 : -1;
    let last: Group | undefined;
    let old = NOTHING;
    let cost = NOTHING;
    for (let l = 0; l < this.totals.length; l++) {
      const level = this.branch.levels[l]!;
      const at = level.groupOf[line]!;
      if (level.groups[at] !== last) {
        last = level.groups[at]!;
        old = this.now[l]![at]!;
        cost = this.costOf(level, last);
      }
      this.now[l]![at] = cost;
      this.totals[l]! += cost.total - old.total;
      const eligible = this.eligible[l]!;
      for (let b = 0; b < eligible.length; b++) eligible[b]! += (cost.eligible[b] ?? 0) - (old.eligible[b] ?? 0);
    }
  }

  /** The same for many lines at once: each group is priced once, and not again after every line. */
  toggleAll(lines: readonly number[]): void {
    if (lines.length < 2) { if (lines.length) this.toggle(lines[0]!); return; }
    for (const line of lines) {
      this.has[line] = !this.has[line];
      this.count += this.has[line] ? 1 : -1;
    }
    for (let l = 0; l < this.totals.length; l++) {
      const level = this.branch.levels[l]!;
      const now = this.now[l]!;
      const eligible = this.eligible[l]!;
      for (const at of new Set(lines.map((line) => level.groupOf[line]!))) {
        const old = now[at]!;
        const cost = (now[at] = this.costOf(level, level.groups[at]!));
        this.totals[l]! += cost.total - old.total;
        for (let b = 0; b < eligible.length; b++) eligible[b]! += (cost.eligible[b] ?? 0) - (old.eligible[b] ?? 0);
      }
    }
  }

  private costOf(level: Level, group: Group): GroupCost {
    const { lines } = group;
    let key: number | string = 0;
    if (lines.length <= 30) for (let i = 0; i < lines.length; i++) key |= this.has[lines[i]!] ? 1 << i : 0;
    else key = lines.map((line) => (this.has[line] ? '1' : '0')).join('');
    if (key === 0) return NOTHING;
    let cost = group.known.get(key);
    if (!cost) {
      const present = lines.filter((line) => this.has[line]);
      const prices = present.length === 1
        ? [{ product: level.product[present[0]!]!, price: level.alone[present[0]!]! }]
        : priceLines(this.branch, level, group.pools, present);
      cost = {
        total: prices.reduce((sum, p) => sum + p.price, 0),
        eligible: this.branch.shelf.benefits.map(({ excluded }) => prices.reduce((sum, p) => sum + (excluded.has(p.product.code) ? 0 : p.price), 0)),
      };
      group.known.set(key, cost);
    }
    return cost;
  }

  /**
   * Which level's prices hold. The basket is measured before the promotions that ask for a basket size, so that a
   * promotion can't undo its own condition; and those promotions never make the basket dearer.
   */
  level(): number {
    let reached = 0;
    while (reached + 1 < this.totals.length && this.branch.levels[reached + 1]!.from <= this.totals[0]!) reached++;
    return this.totals[reached]! < this.totals[0]! ? reached : 0;
  }

  benefits(usedNow?: Agorot[]): Agorot[] {
    return benefitAmounts(this.branch.shelf.benefits, this.eligible[this.level()]!, usedNow);
  }

  final(usedNow?: Agorot[]): Agorot {
    const shelf = this.totals[this.level()]!;
    return this.branch.shelf.benefits.length ? this.benefits(usedNow).reduce((left, off) => left - off, shelf) : shelf;
  }
}
