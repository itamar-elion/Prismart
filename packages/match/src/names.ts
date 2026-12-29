import type { Match } from './types.ts';
import { looseOf, withoutBox } from './loose.ts';
import type { Size } from './size.ts';
import { isUnit, sizeIn } from './size.ts';
import { plain, usualWords } from './words.ts';

export type Name = {
  /** What to look for, without the amounts. */
  words: string[];
  /** "2 חלב" is two of them. Null when the name doesn't say. */
  count: number | null;
  /** "חצי קילו", "1.5 ליטר". */
  size: Size | null;
  /** It says that the number counts packs: "6 חבילות נייר טואלט". */
  packs: boolean;
};

const NUMBERS: Record<string, number> = {
  שני: 2, שתי: 2, שתימ: 2, שנימ: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5, שש: 6, שישה: 6,
};
const PARTS: Record<string, number> = { חצי: 0.5, רבע: 0.25 };
const PACKS = new Set(['חבילה', 'חבילת', 'חבילות']);

/** Splits a name on the list into what it is and how much. Only what is certainly an amount is taken out. */
export function readName(name: string): Name {
  // "חלב x2", "חלב ×2"
  const times = /^(.*\S)\s*[x×*]\s*(\d{1,2})\s*$/i.exec(name) ?? undefined;
  let words = usualWords(times ? times[1]! : name);
  let count = times ? Number(times[2]) : null;
  let size: Size | null = null;

  // An amount with a unit, wherever it stands: "חצי קילו", "1 ליטר", or the unit alone in front: "ליטר חלב".
  for (let i = 0; i < words.length && !size; i++) {
    if (!isUnit(words[i]!) || /^[א-ת]$/.test(words[i]!) && !Number(words[i - 1])) continue;
    // "קולה ליטר וחצי": the word before the unit is the thing, and the one is not said.
    const oneAndHalf = words[i + 1] === 'וחצי';
    const said = words[i - 1];
    const amount = said === undefined ? 1 : Number(said) || PARTS[said] || NUMBERS[said];
    const before = !amount && oneAndHalf ? undefined : said;
    const number = amount || (oneAndHalf ? 1 : 0);
    if (!number) continue;
    const found = sizeIn(`${number} ${words[i]}`)!;
    // "12 ביצים" is one carton, and the unit is also the thing itself.
    if (words[i] === 'ביצימ') {
      if (said === undefined) break;
      size = found;
      words = [...words.slice(0, i - 1), ...words.slice(i)];
      break;
    }
    const from = before === undefined ? i : i - 1;
    const to = i + (oneAndHalf ? 2 : 1);
    if (words.length === to - from) break;
    size = oneAndHalf ? { ...found, amount: found.amount * (number + 0.5) / number } : found;
    words = [...words.slice(0, from), ...words.slice(to)];
  }

  // A number in front counts, unless it is the name itself: "7 אפ".
  const first = words[0] ?? '';
  const number = /^\d{1,2}$/.test(first) ? Number(first) : NUMBERS[first];
  if (count === null && number && words.length > 1 && !/^(אפ|up)$/.test(words[1]!)) {
    count = number;
    words = words.slice(1);
  }
  const packs = PACKS.has(words[0] ?? '') && words.length > 1;
  if (packs) words = words.slice(words[1] === 'של' && words.length > 2 ? 2 : 1);
  // Taking out the amount can leave "של": "קילו של עגבניות".
  if (words[0] === 'של' && words.length > 1) words = words.slice(1);
  return { words: withoutBox(words), count, size, packs };
}

/**
 * Letters and signs that `plain` leaves out: other alphabets, emoji. What is left of such a name may be the same for two
 * different things, so it is compared as it was written.
 */
const OTHER_SIGNS = /[^\u0000-\u00ff\u0590-\u05ff\u2000-\u206f\u20aa]/;
const asWritten = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Whether there is a word in it to look for among the products. */
export const isSearchable = (name: string): boolean => !OTHER_SIGNS.test(name) && /[a-zא-ת]/.test(plain(name));

/** Of fruit and vegetables a weight is only how much to buy this time, also when they come in a bag. */
const keyOf = (words: string[], said: Size | null) => {
  const size = said?.of === 'g' && looseOf(words) ? null : said;
  return [...words, ...(size ? [`${size.amount}${size.of}`] : [])].join(' ');
};

/** Two names with the same key are the same shopping. A size stays in it: a litre and a half is another bottle. */
export function itemKey(name: string): string {
  if (!isSearchable(name)) return asWritten(name).slice(0, 200);
  const { words, size } = readName(name);
  return keyOf(words, size).slice(0, 200);
}

/** The name to keep a choice under. For what is sold by weight, "חצי קילו" is only how much to buy this time. */
export function keyFor(name: string, byWeight: boolean): string {
  if (!isSearchable(name)) return itemKey(name);
  const { words, size } = readName(name);
  return keyOf(words, byWeight && size?.of === 'g' ? null : size).slice(0, 200);
}

export function findMatch(matches: Match[], name: string): Match | undefined {
  const exact = matches.find((match) => match.name === itemKey(name));
  if (exact?.choice) return exact;
  const loose = matches.find((match) => match.name === keyFor(name, true));
  return loose?.choice?.byWeight ? loose : exact;
}
