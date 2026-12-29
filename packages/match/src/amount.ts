// How much of a thing the list asks for. The list keeps a name and a number, and the unit is in the name: "2 קילו עגבניות" is
// a weight, and 4 of "עגבניות" are four tomatoes. So phones with an earlier version read the same list and lose nothing.
import { isSingle, looseOf } from './loose.ts';
import { readName } from './names.ts';
import { sizeIn } from './size.ts';
import type { Choice } from './types.ts';

export type Unit = 'piece' | 'box' | 'kilo' | 'count';

export type Amount = {
  /** `count` is of whatever the product is: cartons of milk. */
  unit: Unit;
  /** In grams when the unit is `kilo`. */
  value: number;
  /** false: nobody wrote how much, and this is what people usually buy. */
  said: boolean;
  /** What it weighs, or about what. Null when that is not known, or the product comes in packs. */
  grams: number | null;
  /** The name without the amount. */
  title: string;
  /** What can be chosen instead. */
  units: Unit[];
};

type Fields = { name: string; quantity: number };

const WEIGHT = /(?:^|\s)(?:(?:\d+(?:[.,]\d+)?|חצי|רבע|שני|שתי|שלושה|ארבעה|חמישה)\s*)?(?:ק["״”]?ג|קילו(?:גרם)?|kg|גרם|גר['׳]?|ג['׳])(?:\s+וחצי)?(?=\s|$)/i;
const COUNT = /^\s*(?:\d{1,2}|שני|שתי|שתיים|שניים|שלוש|שלושה|ארבע|ארבעה|חמש|חמישה|שש|שישה)\s+|\s*[x×*]\s*\d{1,2}\s*$/i;
const BOX = /^\s*(?:קופס|סלסל|סלסיל|מארז|חביל)[א-ת]*\s+/;
const OF = /^\s*של\s+/;

/** The name as it was written, without its amount. As it is, when it is not clear what to take out. */
function titleOf(name: string): string {
  const { words } = readName(name);
  let left = name.replace(WEIGHT, ' ').replace(COUNT, '').replace(OF, '');
  if (looseOf(words)?.unit === 'box') left = left.replace(BOX, '').replace(OF, '');
  left = left.trim().replace(/\s+/g, ' ');
  const now = readName(left);
  return left && now.words.join(' ') === words.join(' ') && !now.size && now.count === null ? left : name;
}

/**
 * How much is wanted. `choice` is the product, when it is known: what is sold by weight and isn't counted by the piece is in
 * kilograms, and without a word about the amount a bag of carrots is one bag.
 */
export function amountOf({ name, quantity }: Fields, choice?: Pick<Choice, 'byWeight'> | null): Amount {
  const said = readName(name);
  const loose = looseOf(said.words);
  const packs = choice ? !choice.byWeight : false;
  if (!loose && !choice?.byWeight) {
    return { unit: 'count', value: quantity, said: true, grams: null, title: name, units: ['count'] };
  }
  const title = titleOf(name);
  const units: Unit[] = loose ? [loose.unit, 'kilo'] : ['kilo'];
  // A part of a unit is a weight: a receipt read by an earlier version left "0.52" there.
  const times = quantity === 1 ? said.count ?? 1 : quantity;
  if (said.size?.of === 'g' || !loose || !Number.isInteger(quantity)) {
    const grams = Math.round(said.size?.of === 'g' ? times * said.size.amount : times * 1000);
    return { unit: 'kilo', value: grams, said: true, grams, title, units };
  }
  const isSaid = quantity !== 1 || said.count !== null || loose.unit === 'box' || loose.usual === 1 || isSingle(name, loose);
  if (!isSaid && packs) return { unit: 'count', value: 1, said: false, grams: null, title, units };
  const value = isSaid ? times : loose.usual;
  return { unit: loose.unit, value, said: isSaid, grams: packs ? null : value * loose.grams, title, units };
}

/** A weight as the list writes it in a name. */
const weightWords = (grams: number) => (grams === 500 ? 'חצי קילו' : grams < 1000 ? `${grams} גרם` : `${grams / 1000} קילו`);

/** The name and the number that say this amount. */
export function withAmount(title: string, { unit, value }: Pick<Amount, 'unit' | 'value'>): Fields {
  if (unit === 'kilo') return { name: `${weightWords(value)} ${title}`, quantity: 1 };
  // One alone would be read as "nobody said".
  if (unit === 'piece' && value === 1 && !amountOf({ name: title, quantity: 1 }).said) return { name: `1 ${title}`, quantity: 1 };
  return { name: title, quantity: value };
}

const perOne = (title: string) => looseOf(readName(title).words)?.grams ?? 1000;

/** The same amount in the other unit, rounded to what one would ask for. */
export function inUnit({ title, unit, value, grams }: Amount, next: Unit): Pick<Amount, 'unit' | 'value'> {
  if (next === unit) return { unit, value };
  if (next === 'kilo') return { unit: next, value: Math.max(250, Math.round((grams ?? value * perOne(title)) / 250) * 250) };
  return { unit: next, value: Math.max(1, Math.round((unit === 'kilo' ? value / perOne(title) : value))) };
}

/** One step more or less. Null: it can't go further. */
export function step({ unit, value }: Pick<Amount, 'unit' | 'value'>, by: 1 | -1): number | null {
  if (unit !== 'kilo') return by < 0 ? (value > 1 ? value - 1 : null) : value < 999 ? value + 1 : null;
  if (by > 0) return value >= 99_000 ? null : value < 1000 ? (Math.floor(value / 250) + 1) * 250 : (Math.floor(value / 500) + 1) * 500;
  if (value <= 250) return value > 100 ? 100 : null;
  return value <= 1000 ? (Math.ceil(value / 250) - 1) * 250 : (Math.ceil(value / 500) - 1) * 500;
}

/** The number for a till: kilograms of what is sold by weight, and packs of the rest. */
export function tillQuantity(item: Fields, choice: Choice): number | null {
  const amount = amountOf(item, choice);
  if (choice.byWeight) return amount.grams! / 1000;
  const loose = looseOf(readName(item.name).words);
  if (!loose || amount.unit === 'count' || amount.unit === 'box') return amount.unit === 'count' && !loose ? null : amount.value;
  const pack = sizeIn(choice.label);
  const pieces = amount.unit === 'kilo' ? Math.max(1, Math.round(amount.value / loose.grams)) : amount.value;
  if (pack?.of !== 'g') return pieces;
  const packs = Math.ceil((amount.unit === 'kilo' ? amount.value : pieces * loose.grams) / pack.amount);
  // Two pineapples are never five tins.
  return amount.unit === 'kilo' ? packs : Math.min(pieces, packs);
}

/** How much of it in a unit that doesn't change with the way it was written: pieces, or the plain number. */
export function comparableAmount(item: Fields): number {
  const { unit, value } = amountOf(item);
  const loose = looseOf(readName(item.name).words);
  return unit === 'kilo' && loose ? value / loose.grams : value;
}

/** Both together. What nobody gave an amount for takes the other's. */
export function together(a: Fields, b: Fields): Fields {
  const [one, other] = [amountOf(a), amountOf(b)];
  if (one.unit === 'count' || other.unit === 'count') return { name: a.name, quantity: a.quantity + b.quantity };
  if (!one.said && other.said) return withAmount(one.title, other);
  const { value } = inUnit(other, one.unit);
  return withAmount(one.title, { unit: one.unit, value: one.value + value });
}

/** A new name, for the same amount unless it says one itself. */
export function renamed(item: Fields, next: string, choice?: Pick<Choice, 'byWeight'> | null): Partial<Fields> {
  const said = readName(next);
  const amount = amountOf(item, choice);
  if (said.size?.of === 'g' || (said.count !== null && looseOf(said.words))) return { name: next, quantity: 1 };
  if (amount.unit === 'count' || (amount.title === item.name && amount.unit !== 'kilo')) return { name: next };
  if (!amount.said) return { name: next };
  // Another thing may not come by the piece: then only what was a weight stays.
  return amount.unit === 'kilo' || looseOf(said.words) ? withAmount(next, amount) : { name: next, quantity: amount.value };
}
