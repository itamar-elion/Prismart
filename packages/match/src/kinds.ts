// What a product is, apart from who makes it and how it is packed. Lists, not rules: a word that is in none of them is
// treated as a real difference, so what is missing here costs an option in "any brand" and never a wrong price.
import type { Found } from './types.ts';
import { isUnit } from './size.ts';
import { plain, usualWords } from './words.ts';

const phrases = (text: string) => text.split(',').map((phrase) => plain(phrase)).filter(Boolean).sort((a, b) => b.length - a.length);

const BRANDS = phrases(`תנובה, טרה, יטבתה, שטראוס, גד, מחלבות גד, משק צוריאל, יופלה, דנונה, אסם, תלמה, עלית, סוגת, שטיבל, אחלה, צבר, שמיר, מיקי, יכין,
  פרי הגליל, ויטה, סנפרוסט, תפוגן, הלמנס, היינץ, ברילה, ויסוצקי, לנדוור, נסטלה, טסטרס צויס, נסקפה, ג'ייקובס, נספרסו, סטארקיסט, פוסידון,
  וילי פוד, עץ הזית, מיה, יד מרדכי, זיתא, הר ברכה, אל ארז, בארכה, אחווה, אנגל, ברמן, דגנית עין בר, ויליגר, סלית, מלח הארץ, קוואקר,
  פריגת, פרימור, ספרינג, נביעות, מי עדן, עין גדי, קוקה קולה, פפסי, טמפו, שוופס, גולדסטאר, מכבי, קרלסברג, הייניקן, טובורג, סנו, סוד, לילי, מולט, טאצ',
  פיירי, פלמוליב, אריאל, טייד, פרסיל, בדין, מקסימה, קליר, הוואי, פינוק, דאב, נקה 7, הד אנד שולדרס, פנטן, קולגייט, אלמקס, אורביטול, האגיס,
  פמפרס, טיטולים, עוף טוב, מאמא עוף, זוגלובק, טירת צבי, יחיעם, טבעול, אלפרו, לורפק, מוטי, תפארת, מאסטר שף, קיקומן, ניקול, מוטי`);

// A chain's name on its own products.
const CHAINS = phrases(`המותג, מותג, שופרסל, רמי לוי, קרפור, אושר עד, יוחננוף, טיב טעם, ויקטורי, חצי חינם, יינות ביתן, מגה, סופר פארם, גוד פארם`);

const PACKING = phrases(`בקרטון, קרטון, בבקבוק, בקבוק, בשקית, שקית, שקיק, שקיקים, פחית, בפחית, צנצנת, קופסה, קופסא, קופסת, תבנית, מארז, במארז,
  חבילה, לחיץ, ארוז, שקיל, במשקל, משקל, תפזורת, טרי, טריה, טריים, טריות, ישראל, ישראלי, סוג א, מובחר, איכות, מהדרין, בדץ, כשר, כשל"פ, חדש, מבצע, קלאסי, רגיל, רגילה,
  מאכל, גודל, שומן, של, עם, יחידות, יח, יח', גרם, מ"ל, ליטר, ק"ג, מפוסטר, מהומגן, בד"צ, מעדניה, פרוס, פרוסה, פרוסות, צרור, גליל, גלילים, גולמית, שולחן`);

// These turn a thing into another thing, whatever stands before them: "חלב גוף", "מלח למדיח", "חיתולים למבוגרים".
const OTHER_THING = new Set(phrases(`סויה, שקדים, קוקוס, גוף, לפנים, שיער, לשיער, ידיים, למדיח, מדיח, לכלב, לכלבים, לחתול, לחתולים, כלב, חתול, לתינוק, תינוק, לתינוקות, לילדים,
  למבוגרים, מבוגרים, בטעם, מרוכז, ממותק, אבקה, אבקת, למריחה, מיובשת, מיובש, מיובשות, מיובשים, קפוא, קפואה, קפואים, קפואות, מטוגן, מטוגנת, מרוסקות, מרוסק,
  שימורים, במלח, בחומץ, חמוץ, חמוצים, כבוש, קר, גלידה, חטיף, סוכריות, מעדן, רוטב, מיץ, מרק, סלט, תרכיז, רסק, לח, רצפה, לרצפה, מזוקקים, יבש, קפסולות,
  נטול, ללא, לייט, דיאט, זירו, כוסמין, גלוטן, אורגני, וניל, שומשום, זית, תירס, חום, תופח, מלא, זיתים, מלוחה, מתוקה, תות, אפרסק, מיני, מתנת, סגול, ירוק, שרי, שוקולד`));

const usual = (text: string) => usualWords(text);
const without = (text: string, drop: string[]) =>
  drop.reduce((left, phrase) => left.replaceAll(` ${phrase} `, ' '), ` ${text.replaceAll(' ', '  ')} `).split(' ').filter(Boolean);

/** The words that say what the product is. `keep` are words the person wrote: they always count. */
export function kindWords(product: Pick<Found, 'name' | 'manufacturer'>, keep: string[] = []): string[] {
  const kept = new Set(keep.flatMap((word) => word.split(' ')));
  // A maker's name counts only as a whole, or a maker called "שמן זית בע״מ" would hide what the product is.
  const maker = plain(product.manufacturer);
  const drop = [...(maker ? [maker] : []), ...BRANDS, ...CHAINS, ...PACKING]
    .filter((phrase) => !phrase.split(' ').some((word) => kept.has(word)));
  const left = without(plain(product.name), drop).filter((word) => !/^[\d.]+$/.test(word) && !isUnit(word) || word === 'ביצימ');
  return [...new Set(usual(left.join(' ')).flatMap((word) => word.split(' ')))].filter((word) => word.length > 1);
}

export const isOtherThing = (word: string): boolean => OTHER_THING.has(word);

/** A name to show: single spaces, and the percent sign after its number. */
export function cleanName(name: string): string {
  return name.replace(/(?<!\d\s?)%\s*(\d+(?:\.\d+)?)/g, '$1% ').replace(/(\d)\s+%/g, '$1%')
    .replace(/(\d%?)(?=[א-ת])/g, '$1 ').replace(/(\d%)(?=\d)/g, '$1 ')
    .replace(/[_|~^]+/g, ' ').replace(/^[\s\-.,*]+|[\s\-.,*]+$/g, '').replace(/\s+/g, ' ');
}
