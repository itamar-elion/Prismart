import { cleanName, isEveryday, isOtherThing, kindWords, makerOf } from './kinds.ts';
import { looseOf } from './loose.ts';
import { readName } from './names.ts';
import { comparable, showSize, sizeOf } from './size.ts';
import type { Size } from './size.ts';
import type { Choice, Found, Option } from './types.ts';
import { plain, termsOf, usualWords } from './words.ts';

/** Bought loose and by many names, so the chains' own codes are the product itself and not a private label. */
const LOOSE = new Set(['produce', 'meat', 'bread']);
const MOST_BARCODES = 40;
/** Parts of names that are written as one thing in two words. */
const FORM_WORDS = ['תפוח', 'תפוחי', 'אדמה', 'גבינת', 'גב'];
/**
 * Names that the files give to different things alike: dry chickpeas and the spread are both "חומוס 500 גרם", and beans
 * and peas come dry, frozen and in tins. "Any brand" would mix their prices, so they are offered only one by one.
 */
const UNCLEAR = ['חומוס', 'שעועית לבנה', 'שעועית ירוקה', 'אפונה'].map((name) => usualWords(name));

type Judged = { found: Found; words: string[]; size: Size | null; score: number; exact: boolean };

export type Options = {
  /** Up to four, the likeliest first. */
  options: Option[];
  /** One of the kinds on offer, from any maker. Null when no kind has two makers. */
  anyBrand: Option | null;
};

const spread = (found: Found) => Math.log2(1 + found.branches);

/** How unlike the plain, everyday product it is. Zero is the thing itself. */
function judge(found: Found, wanted: string[], size: Size | null, loose: boolean, boxed: boolean): Judged {
  const terms = termsOf(wanted).map((ways) => ways.map((way) => usualWords(way).join(' ')));
  const words = kindWords(found, wanted);
  const name = ` ${words.join(' ')} `;
  const has = terms.map((ways) => ways.some((way) => name.includes(` ${way} `)));
  const explained = new Set(terms.flat().flatMap((way) => way.split(' ')));
  const extra = words.filter((word) => !explained.has(word) && !isEveryday(word));
  const starts = terms[0]!.some((way) => name.startsWith(` ${way} `));
  const own = sizeOf(found);
  let score = 1.2 * Math.min(3, extra.filter((word) => !isOtherThing(word)).length) + 4 * extra.filter(isOtherThing).length;
  if (!starts) score += 4;
  if (!has.every(Boolean)) score += 3;
  if (size && !comparable(size, own)) score += 5;
  // What people buy in a box is offered in a box first, and by weight where there is none.
  if (boxed) score += found.weighted ? 2.5 : 0;
  else if (loose && found.barcode) score += found.chains >= 3 ? 1.5 : 2.5;
  // Juice, or dish soap that smells of lemon.
  if (loose && own?.of === 'ml') score += 5;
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
    choice, name, maker: makerOf(found.manufacturer), size: found.weighted ? '' : showSize(size),
    priceFrom: Number(found.price_from), priceTo: Number(found.price_to), chains: found.chains, branches: found.branches,
  };
}

/** The product's name without makers, packing and size, for "any brand": "חלב 3%". */
function kindName(product: Found, words: string[]): string {
  const name = cleanName(product.name);
  // Some words of a phrase that has one usual form ("תפוח אדמה") differ from the words of that form.
  const all = new Set([...words, ...kindWords({ ...product, name }), ...FORM_WORDS]);
  return name.split(' ')
    .filter((word) => { const parts = plain(word).split(' '); return parts.every((part) => all.has(part)) || usualWords(word).join(' ').split(' ').every((w) => all.has(w)); })
    .filter((word) => !/^[\d.]+$/.test(word)).join(' ') || name;
}

/**
 * What to offer for a name on the list, out of what the database found for it. Chain codes are offered only for what is
 * sold loose; a chain's own brand comes in under "any brand".
 */
export function optionsFor(name: string, category: string, found: Found[]): Options {
  const { words, size } = readName(name);
  if (!words.length) return { options: [], anyBrand: null };
  const loose = LOOSE.has(category);
  const kind = looseOf(words);
  const all = found.map((product) => judge(product, words, size?.of === 'g' && (product.weighted || kind) ? null : size, loose, kind?.unit === 'box'));

  // The chains name the same tomato differently, so what is sold loose is joined by what it is.
  const kinds: Judged[][] = [];
  for (const one of all.filter(({ found: { barcode, weighted } }) => barcode === null && (loose || weighted))) {
    const kind = kinds.find(([first]) => first!.found.weighted === one.found.weighted && sameWords(first!.words, one.words));
    if (kind) kind.push(one);
    else kinds.push([one]);
  }
  const offered = [
    // What several makers sell is the ordinary kind: milk with 3% before milk with 1%.
    ...all.filter((one) => one.found.barcode !== null)
      .map((one) => ({ one, score: one.score - 0.4 * Math.log2(Math.max(1, alike(one, all).length)), option: () => single(one) })),
    ...kinds.map((kind) => {
      const chains = new Set(kind.flatMap(({ found: { codes } }) => Object.keys(codes ?? {}))).size;
      const main = kind.reduce((a, b) => (b.found.branches > a.found.branches ? b : a));
      const label = kindName(main.found, main.words);
      return { one: main, score: main.score - 0.2 * chains, option: () => join([main, ...kind.filter((k) => k !== main)], label, label) };
    }),
  ].sort((a, b) => a.score - b.score);

  const best = offered[0]?.score ?? 0;
  const seen = new Map<string, Set<string>>();
  const options: Option[] = [];
  const shown: Judged[] = [];
  for (const { one, score, option } of offered) {
    if (options.length === 4 || score > best + 5) break;
    const next = option();
    // Two barcodes can look the same to a person; the one sold in more places stands for both. Another maker tells them
    // apart, but not when one of the files leaves it out.
    const looks = `${plain(next.name)}|${next.size}`;
    const makers = seen.get(looks);
    if (makers && (!next.maker || makers.has('') || makers.has(next.maker))) continue;
    seen.set(looks, (makers ?? new Set()).add(next.maker));
    options.push(next);
    if (one.found.barcode !== null && score <= best + 2) shown.push(one);
  }
  // The first kind on offer that has more than one maker. Its label says exactly which kind that is.
  for (const one of shown) {
    const any = anyBrand(one, all);
    if (any) return { options, anyBrand: any };
  }
  return { options, anyBrand: null };
}

const alike = (reference: Judged, all: Judged[]) => all.filter((one) =>
  !one.found.weighted && sameWords(one.words, reference.words) && comparable(one.size, reference.size));

/** The same kind of thing in a comparable size. Whatever is in doubt stays out: a missing price is better than a wrong one. */
function anyBrand(reference: Judged, all: Judged[]): Option | null {
  if (!reference.exact || !reference.size || reference.found.weighted) return null;
  if (UNCLEAR.some((words) => sameWords(words, reference.words))) return null;
  const same = alike(reference, all);
  if (same.length < 2) return null;
  const name = kindName(reference.found, reference.words);
  const joined = join([reference, ...same.filter((one) => one !== reference)], '', name);
  joined.choice.label = `${name}, ${joined.size}, כל מותג`;
  return joined;
}
