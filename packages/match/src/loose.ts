// Fruit and vegetables: people count them, and shops weigh them.
import { plain, usualWords } from './words.ts';

export type Loose = {
  /** What one is called: a single fruit, or the box it is sold in. */
  unit: 'piece' | 'box';
  /** What one weighs, with its peel. */
  grams: number;
  /** How many are meant when nobody says. */
  usual: number;
};

type Entry = Loose & { forms: string[]; singles: string[] };

/**
 * An average weight and a usual amount for each: "any amount ; only one ; grams ; usual". A word for both one and many, such
 * as "בצל", stands on the left only.
 *
 * The weights are estimates: between what an Israeli greengrocer writes on Wolt (Yevulei HaSharon: 5 cucumbers 500 grams, 4
 * tomatoes 500, 4 onions 600, 5 potatoes 1000, 5 carrots 500, 5 bananas 1000), read in December 2026, and general tables
 * (weightofstuff.com, canr.msu.edu/resources/how_much_should_i_buy), where they differ. The usual amounts are a guess of
 * about a kilogram of what is eaten daily, and less of the rest.
 */
const PIECES = `
  עגבניות ; עגבניה ; 130 ; 8
  מלפפונים ; מלפפון ; 110 ; 9
  בצל, בצלים ; ; 150 ; 7
  תפוחי אדמה ; תפוח אדמה, תפוד ; 200 ; 5
  בטטות ; בטטה ; 350 ; 3
  גזר, גזרים ; ; 100 ; 10
  פלפלים ; פלפל ; 200 ; 4
  גמבות ; גמבה ; 200 ; 4
  פלפל חריף, פלפלים חריפים ; ; 25 ; 3
  חצילים ; חציל ; 450 ; 2
  קישואים, זוקיני ; קישוא ; 170 ; 4
  שום ; ; 70 ; 1
  סלק, סלקים ; ; 200 ; 3
  קולורבי ; ; 250 ; 2
  שומר ; ; 250 ; 2
  כרוב ; ; 1200 ; 1
  כרובית ; ; 900 ; 1
  ברוקולי ; ; 450 ; 1
  דלורית ; ; 1100 ; 1
  חסה ; ; 350 ; 1
  תפוחים ; תפוח ; 200 ; 5
  בננות ; בננה ; 190 ; 5
  תפוזים ; תפוז ; 250 ; 4
  קלמנטינות ; קלמנטינה ; 120 ; 8
  אגסים ; אגס ; 200 ; 5
  אפרסקים ; אפרסק ; 170 ; 6
  נקטרינות ; נקטרינה ; 160 ; 6
  שזיפים ; שזיף ; 90 ; 8
  משמשים ; משמש ; 45 ; 12
  קיווי ; ; 100 ; 5
  מנגו ; ; 400 ; 2
  לימונים ; לימון ; 130 ; 4
  ליים ; ; 80 ; 3
  אשכוליות ; אשכולית ; 300 ; 3
  פומלה ; ; 900 ; 1
  פומלית ; ; 400 ; 1
  רימונים ; רימון ; 400 ; 2
  אפרסמונים ; אפרסמון ; 200 ; 4
  אבוקדו ; ; 230 ; 2
  אננס ; ; 1400 ; 1
  מלונים ; מלון ; 1200 ; 1
  אבטיח ; ; 6000 ; 1`;

/** Counted by the box. The weight is only for a shop that sells them loose. */
const BOXES = `
  עגבניות שרי, עגבניה שרי, שרי ; ; 500 ; 1
  תות, תותים, תות שדה, תותי שדה ; ; 500 ; 1
  פטריות, שמפיניון, פטריות שמפיניון ; ; 250 ; 1
  אוכמניות ; ; 125 ; 1
  פטל ; ; 125 ; 1`;

/** Words that leave it the same thing. With any other word ("עגבניות מרוסקות", "פלפל שחור") nothing is assumed. */
const KINDS = new Set(`אדום, אדומה, אדומים, אדומות, ירוקה, ירוקים, ירוקות, צהוב, צהובה, צהובים, צהובות, כתום, כתומה, כתומים, סגול, סגולה, סגולים,
  יבש, גדול, גדולה, גדולים, גדולות, קטן, קטנה, קטנים, קטנות, בשל, בשלה, בשלים, בשלות, רך, רכה, רכים, רכות, קשה, קשים, קשות, טרי, טריה, טריים, טריות,
  אורגני, אורגנית, אורגניים, אורגניות, יפה, יפים, יפות, מתוק, מתוקים, מגי, תמר, אשכול, לובלו, בלאדי, האס, חרמון, סמית, גרנד, מוזהב, זהוב, גאלה,
  פינק, ליידי, ערבית, רומית, אייסברג, לסלט, לבישול, לטיגון, לתנור, לאפייה, לצ'יפס, למיץ, לסחיטה, שמפיניון, פורטובלו`
  .split(',').map(plain));
/** The same words after one of these make another thing, or are too often said of one: "בצל ירוק" is a bunch. */
const GREEN = new Set(['פלפל', 'פלפלים', 'גמבה', 'תפוחים', 'תפוח', 'תפוחי אדמה'].map(plain));

const joined = (name: string) => usualWords(name).join(' ');
const read = (table: string, unit: Loose['unit']): Entry[] => table.trim().split('\n').map((line) => {
  const [many = '', one = '', grams, usual] = line.split(';').map((part) => part.trim());
  const list = (text: string) => text.split(',').map((form) => form.trim()).filter(Boolean);
  return {
    unit, grams: Number(grams), usual: Number(usual),
    forms: [...new Set([...list(many), ...list(one)].flatMap((form) => [joined(form), plain(form)]))],
    singles: list(one).map(plain),
  };
});
const FORMS = [...read(PIECES, 'piece'), ...read(BOXES, 'box')]
  .flatMap((entry) => entry.forms.map((form) => ({ form, entry })))
  .sort((a, b) => b.form.length - a.form.length);

/** What the words of a name are, as `readName` gives them. Null when they are not certainly a plain fruit or vegetable. */
export function looseOf(words: string[]): Entry | null {
  const name = `${words.join(' ')} `;
  const found = FORMS.find(({ form }) => name.startsWith(`${form} `));
  if (!found) return null;
  const rest = name.slice(found.form.length).trim().split(' ').filter(Boolean);
  const isKind = (word: string) => KINDS.has(word) || (word === 'ירוק' && found.entry.forms.some((form) => GREEN.has(form)));
  return rest.every(isKind) ? found.entry : null;
}

const BOX = new Set(['קופסה', 'קופסא', 'קופסת', 'קופסאות', 'קופסות', 'סלסלה', 'סלסלת', 'סלסלות', 'סלסילה', 'סלסילת', 'סלסילות', 'מארז', 'מארזי',
  'חבילה', 'חבילת', 'חבילות'].map(plain));

/** "קופסת עגבניות שרי" without the box, which is how they are counted anyway. */
export function withoutBox(words: string[]): string[] {
  if (words.length < 2 || !BOX.has(words[0]!)) return words;
  const rest = words.slice(words[1] === 'של' ? 2 : 1);
  return looseOf(rest)?.unit === 'box' ? rest : words;
}

/** Whether the name, as it was written, speaks of one: "תפוז" and not "תפוזים". */
export const isSingle = (name: string, { singles }: Entry): boolean => {
  const text = ` ${plain(name)} `;
  return singles.some((one) => text.includes(` ${one} `) || text.includes(` ה${one} `));
};
