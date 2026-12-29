import type { Item, Promo } from '@prismart/prices';
import type { Agorot } from './money.ts';

export type Line = {
  id: string;
  /** Units, or kilograms when `byWeight`. A part of a unit counts as a whole one. */
  quantity: number;
  /** Matches only products the chain sells by weight; without it, only products sold by the unit. */
  byWeight?: boolean;
  /** Any of these will do ("any brand"). One barcode: exactly that product. */
  barcodes: string[];
  /** Produce, meat and bakery have no shared barcode, only each chain's own codes. By chain. */
  chainCodes?: Record<string, string[]>;
};

/** A line that is always bought at one shop, such as vegetables at the market. Never priced and never moved. */
export type FixedLine = { id: string; shop: string };

/** `id` is unique among all branches. `chain` is the key used in `Household`. */
export type BranchOffer = {
  id: string;
  chain: string;
  items: Item[];
  promos: Promo[];
  /** Only some of what it sells is known. While a line has no price there, it can be the second stop but not the main shop. */
  partial?: true;
};

export type Benefit = {
  id: string;
  chain: string;
  /** Percent off, or an amount in shekels off each purchase. */
  off: { percent: number } | { amount: number };
  /** The most the benefit gives in a month, and how much of that is used. Both are of the discount, in shekels. */
  monthlyCap?: { amount: number; used: number };
  /** In shekels, counted on the products the benefit applies to. */
  minPurchase?: number;
  /** Product codes the benefit doesn't apply to. */
  excludedCodes?: string[];
  /** `receipt`: the till takes it off. `card`: only the charge is lower, so the receipt won't show it. */
  shownOn: 'receipt' | 'card';
};

export type Household = {
  /** As the chain writes the club in its promotions. */
  clubs: { chain: string; club: string }[];
  benefits: Benefit[];
};

export type PricedLine = {
  lineId: string;
  code: string;
  /** Units, or grams when by weight. */
  amount: number;
  regular: Agorot;
  /** After promotions, before benefits. */
  price: Agorot;
  promoId: string | null;
};

/** `otherMeasure`: the branch has the product, but by weight where the list counts units, or the other way round. */
export type MissingLine = { lineId: string; reason: 'notSold' | 'otherMeasure' };

/** Lines divided between two branches by hand. */
export type OwnSplit = Split & {
  /** The whole basket at the main shop. `saving` is against it, for the lines it sells; what only the second sells is extra. */
  single: Basket;
};

/** One more unit of a line would complete a promotion. `change` is to the final total; below zero, it gets cheaper. */
export type Hint = { lineId: string; code: string; promoId: string; addUnits: 1; change: Agorot };

export type Basket = {
  branchId: string;
  chain: string;
  lines: PricedLine[];
  missing: MissingLine[];
  /** After promotions, before benefits. */
  shelfTotal: Agorot;
  /** After the benefits the till shows. This is what a receipt should say. */
  receiptTotal: Agorot;
  /** After every benefit. */
  finalTotal: Agorot;
  benefits: { id: string; amount: Agorot; shownOn: 'receipt' | 'card' }[];
  hints: Hint[];
};

export type RankedBranch = {
  branchId: string;
  finalTotal: Agorot;
  /** `finalTotal`, plus an estimate for every line the branch lacks. Branches are ordered by it. */
  comparedTotal: Agorot;
  missing: number;
  /** The lines it lacks. */
  missingLineIds: string[];
};

export type Split = {
  /** What stays at the main shop, with whatever it lacks still listed as missing. */
  main: Basket;
  second: Basket;
  movedLineIds: string[];
  /** Exactly the unsplit final total less both final totals. */
  saving: Agorot;
};

export type Request = {
  lines: Line[];
  fixedLines?: FixedLine[];
  branches: BranchOffer[];
  household: Household;
  /** The least saving, in shekels, worth a second trip. */
  threshold: number;
  /** The main shop is one with the fewest lines missing, however cheap the others are, and the cheapest of those. */
  preferWhole?: boolean;
  /** Israel local time, `YYYY-MM-DDTHH:MM`. */
  now: string;
};

export type Advice = {
  /** The whole list at the main shop. Null when no branch sells anything on it. */
  single: Basket | null;
  /** Null when no second trip saves enough. */
  split: Split | null;
  ranking: RankedBranch[];
  /** Lines no branch sells. They don't affect the ranking. */
  soldNowhere: string[];
  fixedLines: FixedLine[];
};
