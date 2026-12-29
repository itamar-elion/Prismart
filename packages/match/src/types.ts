import type { FixedLine, Line } from '@prismart/basket';

/** What a name on the list means: one product, or any of several that are the same thing. */
export type Choice = {
  /** What to show for it: "חלב תנובה 3% 1 ליטר", or "חלב 3%, 1 ליטר, כל מותג". */
  label: string;
  anyBrand: boolean;
  /** Sold by weight. A quantity then means kilograms. */
  byWeight: boolean;
  /** Without `anyBrand` there is exactly one, and no chain codes. */
  barcodes: string[];
  /** Codes that exist in one chain only, by chain. */
  chainCodes: Record<string, string[]>;
};

/** `name` is what `itemKey` gives. `choice: null` is "not now". */
export type Match = { name: string; choice: Choice | null; at: number };

/** One row of the database function `search_products`. */
export type Found = {
  /** null: `codes` has the chains' own codes instead. */
  barcode: string | null;
  codes: Record<string, string[]> | null;
  name: string;
  manufacturer: string;
  quantity: number | null;
  unit: string;
  weighted: boolean;
  chains: number;
  branches: number;
  price_from: number;
  price_to: number;
};

/** A product to choose from. */
export type Option = {
  choice: Choice;
  name: string;
  maker: string;
  /** "1 ליטר", or '' when it isn't known. */
  size: string;
  priceFrom: number;
  priceTo: number;
  chains: number;
  branches: number;
};

/** What the list knows about an item. `place: null` is the supermarket; otherwise it is always bought in that shop. */
export type Wanted = { id: string; name: string; quantity: number; place: string | null };

export type Lines = {
  lines: Line[];
  fixedLines: FixedLine[];
  /** Items nobody chose a product for. They have no price. */
  unmatched: string[];
  /** Items sold by weight whose name gives no weight, so the quantity was taken as kilograms. */
  weightAssumed: string[];
  /** Items that are counted by the piece or the box and sold by weight, so their weight is an average. */
  estimated: string[];
};
