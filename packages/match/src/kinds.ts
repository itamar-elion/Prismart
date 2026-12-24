// What a product is, apart from who makes it and how it is packed. Lists, not rules: a word that is in none of them is
// treated as a real difference, so what is missing here costs an option in "any brand" and never a wrong price.
import type { Found } from './types.ts';
import { isUnit, sizeOf } from './size.ts';
import { plain, usualWords } from './words.ts';

const phrases = (text: string) => text.split(',').map((phrase) => plain(phrase)).filter(Boolean).sort((a, b) => b.length - a.length);

const BRANDS = phrases(`תנובה, טרה, יטבתה, שטראוס, גד, מחלבות גד, משק צוריאל, יופלה, דנונה, אסם, תלמה, עלית, סוגת, שטיבל, אחלה, צבר, מיקי, יכין,
  פרי הגליל, ויטה, סנפרוסט, תפוגן, הלמנס, היינץ, ברילה, ויסוצקי, לנדוור, נסטלה, טסטרס צויס, נסקפה, ג'ייקובס, נספרסו, סטארקיסט, פוסידון,
  וילי פוד, עץ הזית, יד מרדכי, זיתא, הר ברכה, אל ארז, בארכה, אחווה, אנגל, ברמן, דגנית עין בר, ויליגר, סלית, מלח הארץ, קוואקר,
  פריגת, פרימור, ספרינג, נביעות, מי עדן, עין גדי, קוקה קולה, פפסי, טמפו, שוופס, גולדסטאר, מכבי, קרלסברג, הייניקן, טובורג, סנו, סוד, לילי, מולט, טאצ',
  פיירי, פלמוליב, אריאל, טייד, פרסיל, בדין, מקסימה, קליר, הוואי, פינוק, דאב, נקה 7, הד אנד שולדרס, פנטן, קולגייט, אלמקס, אורביטול, האגיס,
  פמפרס, טיטולים, עוף טוב, מאמא עוף, זוגלובק, טירת צבי, יחיעם, טבעול, אלפרו, לורפק, מוטי, תפארת, מאסטר שף, קיקומן, ניקול`);

// A chain's name on its own products.
const CHAINS = phrases(`המותג, מותג, שופרסל, רמי לוי, קרפור, אושר עד, יוחננוף, טיב טעם, ויקטורי, חצי חינם, יינות ביתן, מגה, סופר פארם, גוד פארם`);

const PACKING = phrases(`בקרטון, קרטון, בבקבוק, בקבוק, בשקית, שקית, שקיק, שקיקים, פחית, בפחית, צנצנת, קופסה, קופסא, קופסת, תבנית, מארז, במארז,
  חבילה, לחיץ, ארוז, שקיל, במשקל, משקל, תפזורת, טרי, טריה, טריים, טריות, ישראל, ישראלי, סוג א, מובחר, איכות, מהדרין, בדץ, כשר, כשל"פ, חדש, מבצע, קלאסי, רגיל, רגילה,
  מאכל, גודל, שומן, של, עם, יחידות, יח, יח', גרם, מ"ל, ליטר, ק"ג, מפוסטר, מהומגן, בד"צ, מעדניה, פרוס, פרוסה, פרוסות, צרור, גליל, גלילים, גולמית, שולחן`);

// These turn a thing into another thing, whatever stands before them: "חלב גוף", "מלח למדיח", "חיתולים למבוגרים".
const OTHER_THING = new Set(phrases(`סויה, שקדים, קוקוס, גוף, לפנים, שיער, לשיער, ידיים, למדיח, מדיח, לכלב, לכלבים, לחתול, לחתולים, כלב, חתול, לתינוק, תינוק, לתינוקות, לילדים,
  למבוגרים, מבוגרים, בטעם, מרוכז, ממותק, אבקה, אבקת, למריחה, מיובשת, מיובש, מיובשות, מיובשים, קפוא, קפואה, קפואים, קפואות, מטוגן, מטוגנת, מרוסקות, מרוסק,
  שימורים, במלח, בחומץ, חמוץ, חמוצים, כבוש, קר, גלידה, חטיף, סוכריות, מעדן, רוטב, מיץ, מרק, סלט, תרכיז, רסק, לח, רצפה, לרצפה, מזוקקים, יבש, קפסולות,
  נטול, ללא, לייט, דיאט, זירו, כוסמין, גלוטן, אורגני, וניל, שומשום, זית, תירס, חום, תופח, מלא, זיתים, מלוחה, מתוקה, תות, לימון, אפרסק, מיני, מתנת, סגול, ירוק, שרי, שוקולד`));

// The plain sort of many things. It tells one product from another, but makes none of them less ordinary.
const EVERYDAY = new Set(phrases(`לבן, לבנה, חיטה, דק, דקה, אחיד, שחור, שמפיניון, שמפניון, אפויים`));

// Two ways to write one thing, the first written as the second.
const SAME = `גבינת קוטג: קוטג / גב: גבינה / גבינת עמק: גבינה צהובה עמק / סבון כלים: נוזל כלים / סבון לכלים: נוזל כלים / נוזל לכלים: נוזל כלים /
  שמנת להקצפה: שמנת מתוקה / גל כביסה: נוזל כביסה / גל לכביסה: נוזל כביסה / אבקה לכביסה: אבקת כביסה / שקיות זבל: שקיות אשפה /
  בצל לבן יבש: בצל / בצל יבש: בצל / בצל לבן: בצל / תפוח אדמה לבן: תפוחי אדמה / תפוחי אדמה לבן: תפוחי אדמה / תפוא לבן: תפוחי אדמה / תפוח עץ: תפוח / תפוחים עץ: תפוח / ביצי: ביצים / חלב טבעי: חלב / מגבות נייר: נייר סופג / דגני בוקר קורנפלקס: קורנפלקס /
  סלט חומוס: חומוס / גמבה אדומה: פלפל אדום / מים מינרלים: מים מינרליים / שוקי: שוקיים / חיתולי: חיתולים / מגבוני: מגבונים`
  .split('/').map((pair) => pair.split(':').map((side) => plain(side)) as [string, string])
  .sort(([a], [b]) => b.length - a.length);

/** Replaces whole words, also when two of the same phrase stand next to each other. */
function replaceWords(text: string, phrase: string, by: string): string {
  let left = ` ${text} `;
  for (let at = left.indexOf(` ${phrase} `); at >= 0; at = left.indexOf(` ${phrase} `, at + by.length + 1)) {
    left = `${left.slice(0, at)}${by ? ` ${by} ` : ' '}${left.slice(at + phrase.length + 2)}`;
  }
  return left.trim();
}

/** The words that say what the product is. `keep` are words the person wrote: they always count. */
export function kindWords(product: Pick<Found, 'name' | 'manufacturer' | 'quantity' | 'unit'>, keep: string[] = []): string[] {
  const kept = new Set(keep.flatMap((word) => word.split(' ')));
  // A letter or a number that isn't an amount is a difference: eggs L and M, nappies 3 and 4, formula 1 and 2.
  const amounts = product.name.replace(/\d+(\.\d+)?\s*[*x×X]\s*\d+(\.\d+)?/g, ' ');
  const same = SAME.reduce((text, [from, to]) => replaceWords(text, from, to), plain(amounts));
  const size = sizeOf(product);
  // A maker's name counts only as a whole, and not where the name begins, or a maker called "שמן" would hide the oil.
  const maker = plain(product.manufacturer);
  const drop = [...(maker && !`${same} `.startsWith(`${maker} `) ? [maker] : []), ...BRANDS, ...CHAINS, ...PACKING]
    .filter((phrase) => !phrase.split(' ').some((word) => kept.has(word)));
  const isNumber = (word: string | undefined) => /^[\d.]+$/.test(word ?? '');
  // The amount goes first: once "ליטר" is dropped as packing, the 1 before it looks like a difference.
  const left = drop.reduce((text, phrase) => replaceWords(text, phrase, ''), same.split(' ').filter((word, i, words) => {
    if (isNumber(word)) return !isUnit(words[i + 1] ?? '') && Number(word) !== size?.amount;
    return !isUnit(word) || /^(ביצימ|קפסולות)$/.test(word) || /^[a-z]$/.test(word) && !isNumber(words[i - 1]);
  }).join(' ')).split(' ').filter(Boolean);
  return [...new Set(usualWords(left.join(' ')).flatMap((word) => word.split(' ')))].filter((word) => !/^[א-ת]$/.test(word));
}

export const isOtherThing = (word: string): boolean => OTHER_THING.has(word);
/** Says nothing about how ordinary the product is. */
export const isEveryday = (word: string): boolean => EVERYDAY.has(word) || /%$|^[\d.]+$|^[a-z]$/.test(word);

/** What the files write where a maker is not known. */
const NO_MAKER = new Set(['לא ידוע', 'unknown', 'כללי', 'משתנה', 'יצור עצמי', 'ייצור עצמי']);

/** The maker to show, or '' when the file only fills the place. */
export function makerOf(manufacturer: string): string {
  const maker = manufacturer.trim();
  return /[a-zא-ת]/i.test(maker) && !NO_MAKER.has(maker.toLowerCase()) && !maker.startsWith('המלצת קופאית') ? maker : '';
}

/** A name to show: single spaces, the percent sign after its number, and no "on sale" in front. */
export function cleanName(name: string): string {
  return name.replace(/^\s*\*\s*מבצע\s*\*/, '').replace(/(?<!\d\s?)%\s*(\d+(?:\.\d+)?)/g, '$1% ').replace(/(\d)\s+%/g, '$1%')
    .replace(/(\d%?)(?=[א-ת])/g, '$1 ').replace(/(\d%)(?=\d)/g, '$1 ').replace(/([א-ת]{2})(?=\d)/g, '$1 ')
    .replace(/[_|~^]+/g, ' ').replace(/^[\s\-.,*]+|[\s\-.,*]+$/g, '').replace(/\s+/g, ' ');
}
