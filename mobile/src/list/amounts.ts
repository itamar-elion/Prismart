// The amount of an item in words, and what the household usually means by a name.
import { amountOf, step, withAmount } from '@prismart/match';
import type { Amount, Choice, Unit } from '@prismart/match';
import type { Purchase } from '../runout/suggest.ts';
import { sameItem } from '../runout/suggest.ts';
import type { Item } from './list.ts';
import { splitQuantity } from './quantity.ts';

type Named = Pick<Item, 'name' | 'quantity'>;

/** "350 גרם", "1.5 ק״ג". */
export const weightText = (grams: number): string => (grams < 1000 ? `${grams} גרם` : `${Math.round(grams / 10) / 100} ק״ג`);

/** An average is not known to the gram. */
function roughly(grams: number): string {
  const to = grams < 100 ? 10 : grams < 1000 ? 50 : 100;
  return `בערך ${weightText(Math.round(grams / to) * to)}`;
}

export const unitName: Record<Unit, string> = { piece: 'יחידות', box: 'קופסאות', kilo: 'ק״ג', count: '' };

/** "3 יח׳", "קופסה", "2 ק״ג", "×2". */
export function valueText({ unit, value }: Pick<Amount, 'unit' | 'value'>): string {
  if (unit === 'kilo') return weightText(value);
  if (unit === 'box') return value === 1 ? 'קופסה' : `${value} קופסאות`;
  return unit === 'piece' ? `${value} יח׳` : `×${value}`;
}

export type Shown = {
  title: string;
  /** '' when there is nothing to say: one carton of milk. */
  amount: string;
  /** What was assumed, or about what it weighs. */
  note: string;
};

/** An item as a row shows it. `choice` is its product, when it is known. */
export function shownItem(item: Named, choice?: Choice | null): Shown {
  const all = amountOf(item, choice);
  const { title, unit, value, said, grams } = all;
  if (unit === 'count') return { title, amount: value === 1 ? '' : valueText(all), note: '' };
  if (!said) return { title, amount: '', note: `כמות רגילה: ${valueText(all)}${grams === null ? '' : `, ${roughly(grams)}`}` };
  // The box of a shop has a weight of its own, and only what is sold loose is estimated.
  const weighs = grams !== null && (unit === 'piece' || (unit === 'box' && choice?.byWeight));
  return { title, amount: valueText(all), note: weighs ? roughly(grams) : '' };
}

/** In one line: "עגבניות, 3 יח׳", "חלב ×2". */
export function itemText(item: Named, choice?: Choice | null): string {
  const { title, amount } = shownItem(item, choice);
  return !amount ? title : amount.startsWith('×') ? `${title} ${amount}` : `${title}, ${amount}`;
}

/** What was written, as the list keeps it. Without an amount, a product that was last bought by weight is by weight again. */
export function written(text: string, purchases: Purchase[] = []): Named {
  const { name, quantity } = splitQuantity(text);
  if (quantity !== null) return quantity === 1 && !amountOf({ name, quantity }).said ? withAmount(name, { unit: 'piece', value: 1 }) : { name, quantity };
  const item = { name, quantity: 1 };
  const amount = amountOf(item);
  // "קופסת עגבניות שרי" says it.
  if (amount.unit === 'count' || amount.unit === 'kilo' || amount.title !== name) return item;
  const key = sameItem(name);
  const last = purchases.findLast((one) => sameItem(one.name) === key);
  const before = last && amountOf(last);
  return before?.unit === 'kilo' ? withAmount(name, before) : item;
}

/** What the buttons beside an amount lead to. */
export const steps = (amount: Pick<Amount, 'unit' | 'value'>) => ({ less: step(amount, -1), more: step(amount, 1) });
