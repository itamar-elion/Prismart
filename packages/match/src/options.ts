import { cleanName, isOtherThing, kindWords } from './kinds.ts';
import { readName } from './names.ts';
import { comparable, showSize, sizeOf } from './size.ts';
import type { Size } from './size.ts';
import type { Choice, Found, Option } from './types.ts';
import { plain, termsOf, usualWords } from './words.ts';

/** Bought loose and by many names, so the chains' own codes are the product itself and not a private label. */
const LOOSE = new Set(['produce', 'meat', 'bread']);
const MOST_BARCODES = 40;

type Judged = { found: Found; words: string[]; size: Size | null; score: number; exact: boolean };

export type Options = {
  /** Up to four, the likeliest first. */
  options: Option[];
  /** Everything that is the same as the first option from any maker. Null when there is nothing to add to it. */
  anyBrand: Option | null;
};

const spread = (found: Found) => Math.log2(1 + found.branches);

/** How unlike the plain, everyday product it is. Zero is the thing itself. */
function judge(found: Found, wanted: string[], size: Size | null, loose: boolean): Judged {
  const terms = termsOf(wanted).map((ways) => ways.map((way) => usualWords(way).join(' ')));
  const words = kindWords(found, wanted);
  const name = ` ${words.join(' ')} `;
  const has = terms.map((ways) => ways.some((way) => name.includes(` ${way} `)));
  const explained = new Set(terms.flat().flatMap((way) => way.split(' ')));
  const extra = words.filter((word) => !explained.has(word) && !/%$/.test(word));
  const starts = terms[0]!.some((way) => name.startsWith(` ${way} `));
  const own = sizeOf(found);
  let score = 1.2 * Math.min(3, extra.filter((word) => !isOtherThing(word)).length) + 4 * extra.filter(isOtherThing).length;
  if (!starts) score += 4;
  if (!has.every(Boolean)) score += 3;
  if (size && !comparable(size, own)) score += 5;
  if (loose && found.barcode) score += 2.5;
  return { found, words, size: own, score: score - 0.35 * spread(found), exact: has.every(Boolean) && starts };
}

const sameWords = (a: string[], b: string[]) => a.length === b.length && a.every((word) => b.includes(word));

function join(all: Judged[], label: string, name: string): Option {
  const barcodes = [...new Set(all.flatMap(({ found }) => found.barcode ?? []))].slice(0, MOST_BARCODES);
  const chainCodes: Record<string, string[]> = {};
  for (const { found } of all) {
    for (const [chain, codes] of Object.entries(found.codes ?? {})) {
      chainCodes[chain] = [...new Set([...(chainCodes[chain] ?? []), ...codes])];
    }
  }
  const first = all[0]!;
  return {
    choice: { label: label.slice(0, 200), anyBrand: true, byWeight: first.found.weighted, barcodes, chainCodes },
    name, maker: '', size: first.found.weighted ? '' : showSize(first.size),
    priceFrom: Math.min(...all.map(({ found }) => Number(found.price_from))),
    priceTo: Math.max(...all.map(({ found }) => Number(found.price_to))),
    chains: Math.max(...all.map(({ found }) => found.chains), Object.keys(chainCodes).length),
    branches: all.reduce((sum, { found }) => sum + found.branches, 0),
  };
}

/** One product as a choice. */
function single({ found, size }: Judged): Option {
  const name = cleanName(found.name);
  const choice: Choice = { label: name.slice(0, 200), anyBrand: false, byWeight: found.weighted, barcodes: [found.barcode!], chainCodes: {} };
  return {
    choice, name, maker: found.manufacturer.trim(), size: found.weighted ? '' : showSize(size),
    priceFrom: Number(found.price_from), priceTo: Number(found.price_to), chains: found.chains, branches: found.branches,
  };
}

/** The product's name without makers and packing, for "any brand": "חלב 3%". */
function kindName(name: string, words: string[]): string {
  const said = cleanName(name).split(' ').filter((word) => words.some((w) => usualWords(word).includes(w) || w === plain(word)));
  return said.join(' ');
}

/**
 * What to offer for a name on the list, out of what the database found for it. Chain codes are offered only for what is
 * sold loose; a chain's own brand comes in under "any brand".
 */
export function optionsFor(name: string, category: string, found: Found[]): Options {
  const { words, size } = readName(name);
  if (!words.length) return { options: [], anyBrand: null };
  const loose = LOOSE.has(category);
  const all = found.map((product) => judge(product, words, size?.of === 'g' && product.weighted ? null : size, loose));

  // The chains name the same tomato differently, so what is sold loose is joined by what it is.
  const kinds: Judged[][] = [];
  for (const one of all.filter(({ found: { barcode, weighted } }) => barcode === null && (loose || weighted))) {
    const kind = kinds.find(([first]) => first!.found.weighted === one.found.weighted && sameWords(first!.words, one.words));
    if (kind) kind.push(one);
    else kinds.push([one]);
  }
  const offered = [
    ...all.filter((one) => one.found.barcode !== null).map((one) => ({ one, score: one.score, option: () => single(one) })),
    ...kinds.map((kind) => {
      const chains = new Set(kind.flatMap(({ found: { codes } }) => Object.keys(codes ?? {}))).size;
      const main = kind.reduce((a, b) => (b.found.branches > a.found.branches ? b : a));
      const label = kindName(main.found.name, main.words) || cleanName(main.found.name);
      return { one: main, score: main.score - 0.2 * chains, option: () => join([main, ...kind.filter((k) => k !== main)], label, label) };
    }),
  ].sort((a, b) => a.score - b.score);

  const best = offered[0]?.score ?? 0;
  const seen = new Set<string>();
  const options: Option[] = [];
  let reference: Judged | null = null;
  for (const { one, score, option } of offered) {
    if (options.length === 4 || score > best + 5) break;
    const next = option();
    // Two barcodes can look the same to a person; the one sold in more places stands for both.
    const looks = [next.name, next.maker, next.size].join('|');
    if (seen.has(looks)) continue;
    seen.add(looks);
    options.push(next);
    if (options.length === 1 && one.found.barcode !== null) reference = one;
  }
  return { options, anyBrand: reference && anyBrand(reference, all) };
}

/** The same kind of thing in a comparable size. Whatever is in doubt stays out: a missing price is better than a wrong one. */
function anyBrand(reference: Judged, all: Judged[]): Option | null {
  if (!reference.exact || !reference.size || reference.found.weighted) return null;
  const same = all.filter((one) =>
    !one.found.weighted && sameWords(one.words, reference.words) && comparable(one.size, reference.size));
  if (same.length < 2) return null;
  const name = kindName(reference.found.name, reference.words);
  const joined = join([reference, ...same.filter((one) => one !== reference)], '', name);
  joined.choice.label = `${name}, ${joined.size}, כל מותג`;
  return joined;
}
