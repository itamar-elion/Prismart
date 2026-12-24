import type { Line } from '@prismart/basket';
import { findMatch, readName } from './names.ts';
import type { Lines, Match, Wanted } from './types.ts';

/** The list as `whereToShop` takes it. Items without a product are reported, never guessed. */
export function toLines(items: Wanted[], matches: Match[]): Lines {
  const out: Lines = { lines: [], fixedLines: [], unmatched: [], weightAssumed: [] };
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
    const { count, size } = readName(name);
    // The number beside the item is what the person set last; the one inside the name counts while it was left at 1.
    const times = quantity === 1 ? count ?? 1 : quantity;
    const line: Line = { id, quantity: times, barcodes: choice.barcodes };
    if (Object.keys(choice.chainCodes).length) line.chainCodes = choice.chainCodes;
    if (choice.byWeight) {
      line.byWeight = true;
      if (size?.of === 'g') line.quantity = times * size.amount / 1000;
      else out.weightAssumed.push(id);
    }
    out.lines.push(line);
  }
  return out;
}
