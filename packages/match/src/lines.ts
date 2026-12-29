import type { Line } from '@prismart/basket';
import { amountOf, tillQuantity } from './amount.ts';
import { looseOf } from './loose.ts';
import { findMatch, readName } from './names.ts';
import type { Name } from './names.ts';
import { sizeIn } from './size.ts';
import type { Lines, Match, Wanted } from './types.ts';
import { plain } from './words.ts';

/** Below this, a number counts packs: "3 נייר טואלט" may well be three of them. */
const FEWEST = 6;
/** Counted by the piece and sold in packs. Not here, such as wipes and tissues: a number always counts packs. */
const PIECES = ['נייר טואלט', 'נייר סופג', 'מגבות נייר', 'חיתולים', 'ביצים', 'פיתות', 'לחמניות', 'קפסולות', 'כוסות', 'צלחות', 'שקיות', 'סוללות', 'ספוגים',
  'טונה', 'בירה', 'יוגורט'].map(plain);
/** Of these nobody buys many packs, so without knowing how many are in one it is one. */
const NEVER_MANY = ['נייר טואלט', 'נייר סופג', 'מגבות נייר', 'חיתולים'].map(plain);
const EGGS_IN_CARTON = 12;

/** "12 ביצים" reaches here as 12 of "ביצים", and nobody means twelve cartons. */
function packsFor(pieces: number, { words, size, packs }: Name, label: string): number {
  const name = ` ${words.join(' ')} `;
  const isOne = (thing: string) => name.includes(` ${thing} `);
  if (pieces < FEWEST || packs || size?.of === 'unit' || !PIECES.some(isOne)) return pieces;
  const inPack = sizeIn(label);
  if (words[0] === 'ביצימ') return Math.ceil(pieces / (inPack?.of === 'unit' && inPack.amount >= FEWEST ? inPack.amount : EGGS_IN_CARTON));
  if (inPack?.of === 'unit') return Math.ceil(pieces / inPack.amount);
  if (!NEVER_MANY.some(isOne)) return pieces;
  // "נייר טואלט לילי לבן 32", or "30 ג" where a chain cut the name.
  const last = Number(/(\d+)(?:\s*[א-ת])?$/.exec(label.trim())?.[1] ?? 0);
  return last >= FEWEST ? Math.ceil(pieces / last) : 1;
}

/** The list as `whereToShop` takes it. Items without a product are reported, never guessed. */
export function toLines(items: Wanted[], matches: Match[]): Lines {
  const out: Lines = { lines: [], fixedLines: [], unmatched: [], weightAssumed: [], estimated: [] };
  for (const { id, name, quantity, place } of items) {
    if (place !== null) {
      out.fixedLines.push({ id, shop: place });
      continue;
    }
    const choice = findMatch(matches, name)?.choice;
    if (!choice) {
      out.unmatched.push(id);
      continue;
    }
    const said = readName(name);
    // The number beside the item is what the person set last; the one inside the name counts while it was left at 1.
    let times = quantity === 1 ? said.count ?? 1 : quantity;
    if (!choice.byWeight) times = tillQuantity({ name, quantity }, choice) ?? packsFor(times, said, choice.label);
    const line: Line = { id, quantity: times, barcodes: choice.barcodes };
    if (Object.keys(choice.chainCodes).length) line.chainCodes = choice.chainCodes;
    if (choice.byWeight) {
      line.byWeight = true;
      line.quantity = tillQuantity({ name, quantity }, choice)!;
      if (amountOf({ name, quantity }, choice).unit !== 'kilo') out.estimated.push(id);
      else if (said.size?.of !== 'g' && !looseOf(said.words)) out.weightAssumed.push(id);
    }
    out.lines.push(line);
  }
  return out;
}
