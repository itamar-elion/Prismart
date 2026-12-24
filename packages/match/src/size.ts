import { plain } from './words.ts';

/** Grams, millilitres or units. */
export type Size = { amount: number; of: 'g' | 'ml' | 'unit' };

const UNITS: [RegExp, Size['of'], number][] = [
  [/^(קג|קילו|קילוגרמ|קילוגרמימ|kg)$/, 'g', 1000],
  [/^(ג|גר|גרמ|גרמימ|g|gr)$/, 'g', 1],
  [/^(ל|ליטר|ליטרימ|l|lt)$/, 'ml', 1000],
  [/^(מל|מיליליטר|מיליליטרימ|ml)$/, 'ml', 1],
  [/^(יח|יחי|יחידה|יחידות|גליל|גלילימ|שקיקימ|קפסולות|ביצימ)$/, 'unit', 1],
];

export const isUnit = (word: string): boolean => UNITS.some(([pattern]) => pattern.test(word));

/** A number and the unit after it; `each` is how many such packs come together ("6*1.5 ליטר", "רביעייה 4*140 גרם"). */
export function sizeIn(name: string): Size | null {
  const packs = /(\d+)\s*[*x×X]\s*(?=(\d+(?:\.\d+)?))/.exec(name);
  const words = plain(packs ? name.replace(packs[0], ' ') : name).split(' ');
  for (let i = 1; i < words.length; i++) {
    const number = Number(words[i - 1]);
    const unit = UNITS.find(([pattern]) => pattern.test(words[i]!));
    if (!unit || !(number > 0)) continue;
    // In "50 יח 37*42" the product of the two is the size of a sheet, not how many there are.
    const each = packs && Number(packs[2]) === number ? Number(packs[1]) : /שיש(יה|ית)/.test(plain(name)) ? 6 : 1;
    return { amount: Math.round(number * unit[2] * each * 100) / 100, of: unit[1] };
  }
  return null;
}

/** Some chains cut every name at 20 or 24 letters, so "30 גלילים" can end as "30 ג". */
const isCut = (name: string) => (name.length === 20 || name.length === 24) && /\d\s*[גל]$/.test(name);

/**
 * The name is trusted before the file's own field, which often says "1 unit" about everything, or "1 gram" where it means
 * a kilogram or nothing at all.
 */
export function sizeOf(product: { name: string; quantity: number | null; unit: string }): Size | null {
  const named = isCut(product.name.trim()) ? null : sizeIn(product.name);
  if (named) return named;
  const field = product.quantity ? sizeIn(`${product.quantity} ${product.unit}`) : null;
  return field && field.amount >= (field.of === 'unit' ? 2 : 5) ? field : null;
}

/** Close enough that their prices can be compared: 900 ml and a litre, but not a litre and a litre and a half. */
export function comparable(a: Size | null, b: Size | null): boolean {
  return !!a && !!b && a.of === b.of && a.amount / b.amount >= 0.8 && a.amount / b.amount <= 1.25;
}

export function showSize(size: Size | null): string {
  if (!size) return '';
  const { amount, of } = size;
  if (of === 'unit') return amount === 1 ? 'יחידה' : `${amount} יחידות`;
  if (amount < 1000) return `${amount} ${of === 'g' ? 'גרם' : 'מ״ל'}`;
  const big = Math.round(amount / 10) / 100;
  return `${big} ${of === 'g' ? 'ק״ג' : 'ליטר'}`;
}
