import type { Agorot } from '@prismart/basket';
import type { Shop } from './prices.ts';

/** Keeps the sign on the line of its number. */
const SHEKEL = '\u00a0₪';

/** Every total here is an estimate, so agorot would only pretend to be exact. */
export const about = (amount: Agorot): string => `${Math.round(amount / 100).toLocaleString('en-US')}${SHEKEL}`;
export const exact = (amount: Agorot): string => 
  `${(amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${SHEKEL}`;

const NUMBERS = ['', '', 'שני', 'שלושה', 'ארבעה', 'חמישה', 'שישה', 'שבעה', 'שמונה', 'תשעה', 'עשרה'];

/** "מוצר אחד", "שישה מוצרים", "14 מוצרים". */
export const products = (count: number): string => (count === 1 ? 'מוצר אחד' : `${NUMBERS[count] || count} מוצרים`);

/** What a basket lacks, as a count. */
export const lacking = (count: number): string => (count === 1 ? 'חסר מוצר אחד' : `חסרים ${products(count)}`);

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '');

/** What people call the branch: the chain and the branch, without saying the chain twice. */
export function shopName({ chainName, name }: Pick<Shop, 'chainName' | 'name'>): string {
  const own = name.trim().replace(/\s+/g, ' ');
  if (!own) return chainName;
  return letters(own).includes(letters(chainName)) ? own : `${chainName} ${own}`;
}

/** The letter "ב" joins a Hebrew word, and anything else after a hyphen. */
export const inShop = (name: string): string => (/^[א-ת]/.test(name) ? `ב${name}` : `ב־${name}`);

const day = (time: string) => Date.parse(`${time.slice(0, 10)}T00:00Z`) / 86_400_000;

/** What the prices of a shop rest on, for "לפי ...". `now` is Israel's time. */
export function basis({ asOf, fromReceipts }: Pick<Shop, 'asOf' | 'fromReceipts'>, now: string): string {
  if (!fromReceipts) return `מחירים ${age(asOf, now)}`;
  const [, month, date] = asOf.slice(0, 10).split('-').map(Number);
  return `מה ששילמתם שם מאז ${date}.${month}, ואולי במבצע`;
}

/** How old prices are, for a sentence that begins with "המחירים". Both times are Israel's. */
export function age(asOf: string, now: string): string {
  const days = day(now) - day(asOf);
  if (days <= 0) return `מהיום בשעה ${asOf.slice(11, 16)}`;
  if (days === 1) return `מאתמול בשעה ${asOf.slice(11, 16)}`;
  if (days === 2) return 'מלפני יומיים';
  return `מלפני ${days} ימים`;
}
