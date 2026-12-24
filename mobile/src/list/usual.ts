// What the household bought before, to add again with one tap. Pure, like the rest of the list.
import { itemKey, plain } from '@prismart/match';
import type { Purchase } from '../runout/suggest.ts';
import { sameItem } from '../runout/suggest.ts';
import type { Item } from './list.ts';

export type Usual = Pick<Item, 'name' | 'category'>;

const MOST = 5;
/** Offered before anything is typed only from the second purchase: once is not yet a habit. */
const HABIT = 2;

/** The products bought most, the latest first among equals, that start a word with `typed` and are not on the list. */
export function usual(purchases: Purchase[], items: Pick<Item, 'name' | 'bought'>[], typed = ''): Usual[] {
  const start = plain(typed).trim();
  // Something just ticked is on the screen as bought, and is only worth offering to whoever types it.
  const hidden = new Set(items.filter(({ bought }) => bought === null || !start).map(({ name }) => sameItem(name)));
  const known = new Map<string, Usual & { times: number; at: number }>();
  for (const { name, category, at } of purchases) {
    const key = sameItem(name);
    if (hidden.has(key)) continue;
    const old = known.get(key);
    const latest = !old || at >= old.at ? { name, category, at } : old;
    known.set(key, { ...latest, times: (old?.times ?? 0) + 1 });
  }
  return [...known.values()]
    .filter(({ name, times }) => (start ? begins(name, start) && itemKey(name) !== itemKey(typed) : times >= HABIT))
    .sort((a, b) => b.times - a.times || b.at - a.at)
    .slice(0, MOST)
    .map(({ name, category }) => ({ name, category }));
}

function begins(name: string, start: string): boolean {
  const text = plain(name).trim();
  return text.startsWith(start) || text.includes(` ${start}`);
}
