export const CATEGORIES = [
  { key: 'produce', name: 'פירות וירקות', ask: true, shop: 'הירקן' },
  { key: 'meat', name: 'בשר ודגים', ask: true, shop: 'הקצב' },
  { key: 'bread', name: 'לחם ומאפים', ask: true, shop: 'המאפייה' },
  { key: 'dairy', name: 'חלב וביצים', ask: false },
  { key: 'deli', name: 'סלטים ומעדנייה', ask: false },
  { key: 'frozen', name: 'קפואים', ask: false },
  { key: 'pantry', name: 'מזווה', ask: false },
  { key: 'snacks', name: 'חטיפים ומתוקים', ask: false },
  { key: 'drinks', name: 'שתייה', ask: false },
  { key: 'cleaning', name: 'ניקיון ובית', ask: false },
  { key: 'care', name: 'טיפוח ובריאות', ask: false },
  { key: 'baby', name: 'תינוקות', ask: false },
  { key: 'pets', name: 'חיות מחמד', ask: false },
  { key: 'other', name: 'שונות', ask: false },
] as const;

/** The kind of shop people go to for it, as an example to write. */
export function exampleShop(key: string): string | undefined {
  const found = category(key);
  return 'shop' in found ? found.shop : undefined;
}

export type CategoryKey = (typeof CATEGORIES)[number]['key'];

export function category(key: string): (typeof CATEGORIES)[number] {
  return CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[CATEGORIES.length - 1]!;
}

// Words and phrases, separated by commas. In Hebrew the first noun says what the thing is ("רוטב עגבניות" is a sauce),
// so the earliest match decides, and of two that start together, the longer ("תפוחי אדמה", "עוף קפוא").
const WORDS: Record<Exclude<CategoryKey, 'other'>, string> = {
  produce: `פירות, פרי, ירקות, ירק, עגבניה, עגבניות, עגבניות שרי, מלפפון, מלפפונים, חסה, כרוב, כרובית, ברוקולי, גזר, גזרים,
    בצל, בצלים, בצל ירוק, שום, תפוח אדמה, תפוחי אדמה, תפוד, תפודים, בטטה, בטטות, פלפל, פלפלים, פלפל חריף, גמבה, גמבות, חציל,
    חצילים, קישוא, קישואים, זוקיני, דלעת, דלורית, תירס, פטריות, פטריה, סלק, צנון, צנונית, קולורבי, שומר, סלרי, כרישה,
    שעועית ירוקה, אפונה, ארטישוק, אספרגוס, תרד, מנגולד, קייל, רוקט, עשבי תיבול, פטרוזיליה, כוסברה, שמיר, נענע, בזיליקום, רוזמרין,
    טימין, עירית, נבטים, גינגר, גינגר טרי, תפוח, תפוחים, אגס, אגסים, בננה, בננות, תפוז, תפוזים, קלמנטינה, קלמנטינות, מנדרינה,
    אשכולית, אשכוליות, פומלה, לימון, לימונים, ליים, אבוקדו, ענבים, תות, תותים, אבטיח, מלון, אפרסק, אפרסקים, נקטרינה, נקטרינות,
    שזיף, שזיפים, משמש, משמשים, דובדבנים, מנגו, אננס, קיווי, רימון, רימונים, אפרסמון, אפרסמונים, תאנים, פסיפלורה, אוכמניות,
    פטל, ליצי, תמרים לחים, סלט ירקות`,
  meat: `בשר, עוף, חזה, חזה עוף, כרעיים, שוקיים, כנפיים, פרגית, פרגיות, הודו, שניצל, שניצלים, המבורגר, המבורגרים, קבב, קציצות,
    בקר, כבש, טלה, סטייק, סטייקים, אנטריקוט, סינטה, פילה, צלי, אסאדו, אוסובוקו, צלעות, כבד, לבבות, נקניקיות, נקניקיה, מרגז,
    קורנדביף, דג, דגים, סלמון, אמנון, דניס, לברק, בורי, בקלה, מושט, טחון, בשר טחון, פולקע`,
  bread: `לחם, לחמים, לחמניה, לחמניות, פיתה, פיתות, חלה, חלות, בגט, באגט, גבטה, טורטיה, טורטיות, לאפה, לאפות, בייגל, קרואסון,
    קרואסונים, בורקס, בורקסים, מאפה, מאפים, רוגלך, עוגה, עוגת, מאפינס, פוקצה, לחמי, סופגניות, סופגניה`,
  dairy: `חלב, שוקו, ביצים, ביצה, גבינה, גבינות, גבינת, קוטג, קוטג', יוגורט, יוגורטים, שמנת, חמאה, מרגרינה, לבן, לבנה, לאבנה, צהובה,
    בולגרית, צפתית, מוצרלה, פרמזן, פטה, חלומי, ריקוטה, מסקרפונה, קשקבל, אשל, גיל, מעדן, מעדנים, דנונה, מילקי, רוויון, חלב סויה,
    משקה סויה, משקה שקדים, משקה שיבולת שועל, חלב שקדים, חלב שיבולת שועל, טופו`,
  deli: `סלט, סלטים, חומוס, טחינה מוכנה, חומוס מוכן, חציל במיונז, פסטרמה, נקניק, סלמי, קבנוס, זיתים, חמוצים, כבוש, סלמון מעושן, הרינג,
    מטבוחה, מלפפון חמוץ, מלפפונים חמוצים, מלפפונים במלח, כרוב כבוש`,
  frozen: `קפוא, קפואה, קפואים, קפואות, גלידה, גלידות, ארטיק, ארטיקים, קרטיב, קרטיבים, קרח, פיצה, מלאווח, ג'חנון, בצק עלים,
    שלגון, שלגונים, מוקפץ`,
  pantry: `אורז, פסטה, ספגטי, פתיתים, קוסקוס, בורגול, קינואה, עדשים, שעועית, גרגירי חומוס, גרגרי חומוס, חומוס יבש, קמח, סוכר, מלח, שמן,
    שמן זית, חומץ, קטשופ, מיונז, חרדל, רוטב, רטבים, סויה, טחינה, טחינה גולמית, רסק, רסק עגבניות, שימורי, שימורים, טונה, תירס שימורים,
    קורנפלקס, דגני בוקר, דגנים, גרנולה, שיבולת שועל, קוואקר, דבש, ריבה, סילאן, ממרח, חמאת בוטנים, נוטלה, שוקולד למריחה, תבלין,
    תבלינים, פפריקה, כמון, כורכום, קינמון, פלפל שחור, זעתר, אבקת מרק, אבקת אפיה, אבקת אפייה, מרק, שמרים, סודה לשתיה, וניל,
    סוכר וניל, קורנפלור, פירורי לחם, פריכיות, קרקרים, קרקר, קפה, קפה שחור, קפסולות, נס קפה, תה, קקאו, שוקולית, אטריות, נודלס, גריסים,
    פולנטה, קוקוס, צימוקים, תמרים, אגוזים, שקדים, מצות, מצה, קמח מצה, חלב מרוכז, קרם קוקוס, חלב קוקוס`,
  snacks: `במבה, ביסלי, חטיף, חטיפים, חטיפי, צ'יפס, תפוצ'יפס, דוריטוס, אפרופו, פופקורן, בייגלה, שוקולד, סוכריות, סוכריה, מסטיק, מסטיקים,
    עוגיות, עוגיה, וופל, ופלים, וופלים, פיצוחים, בוטנים, גרעינים, חלבה, מרשמלו, ג'לי, פסק זמן, קליק, אגוזי`,
  drinks: `מים, מים מינרליים, סודה, קולה, קוקה קולה, זירו, ספרייט, פאנטה, מיץ, מיצים, פטל לשתיה, תרכיז, שתיה, שתייה, משקה, משקאות, בירה,
    בירות, יין, וודקה, ויסקי, ערק, לימונדה, תפוזינה, טוניק, משקה אנרגיה, נביעות`,
  cleaning: `נייר, נייר טואלט, נייר סופג, מגבונים לרצפה, מגבות נייר, אקונומיקה, סבון כלים, נוזל כלים, אבקת כביסה, ג'ל כביסה,
    נוזל כביסה, כביסה, מרכך, מרכך כביסה, טבליות למדיח, מדיח, מלח למדיח, ספוג, ספוגים, סקוצ', מטליות, מטלית, שקיות, שקיות זבל,
    שקיות אשפה, שקיות סנדוויץ', ניילון נצמד, נייר כסף, נייר אפיה, נייר אפייה, רדיד, תבנית, תבניות, ניקוי, נוזל רצפות, מסיר, מסיר שומנים,
    סוללות, נורה, נורות, נרות, נר, גפרורים, מפיות, חד פעמי, חד פעמיים, כוסות, צלחות, סכו"ם, מטאטא, מגב, סמרטוט`,
  care: `שמפו, מרכך שיער, מסכה לשיער, סבון, סבון ידיים, סבון גוף, אל סבון, משחת שיניים, מברשת שיניים, מברשות שיניים, חוט דנטלי, מי פה,
    דאודורנט, קרם, קרם לחות, קרם הגנה, תחבושות, טמפונים, פדים, סכיני גילוח, סכין גילוח, קצף גילוח, ג'ל, צמר גפן, מקלוני אוזניים, פלסטרים,
    אקמול, נורופן, אדוויל, ויטמין, ויטמינים, טישו, ממחטות, תרופות`,
  baby: `חיתול, חיתולים, מגבונים, מטרנה, סימילאק, נוטרילון, תמ"ל, מוצץ, מוצצים, בקבוק לתינוק, מחית, מחיות, דייסה, דייסת, גרבר`,
  pets: `אוכל לכלב, אוכל לחתול, אוכל לכלבים, אוכל לחתולים, חול לחתול, חול לחתולים, חול חתולים, בונזו, חטיף לכלב, עצם לכלב, כלב,
    חתול, דוגלי`,
};

/** Drops vowel points, geresh and punctuation, and writes final letters and a doubled yod as the plain ones. */
function normalize(text: string): string[] {
  const finals: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
  return text.toLowerCase()
    .replace(/[\u0591-\u05c7'"`´׳״’‘”“]/g, '')
    .replace(/[ךםןףץ]/g, (letter) => finals[letter]!)
    .replace(/יי/g, 'י')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const PHRASES = new Map<string, CategoryKey>();
let longest = 1;
for (const [key, words] of Object.entries(WORDS) as [CategoryKey, string][]) {
  for (const phrase of words.split(',')) {
    const parts = normalize(phrase);
    PHRASES.set(parts.join(' '), key);
    longest = Math.max(longest, parts.length);
  }
}

/** What two spellings of the same words have in common. */
export function nameKey(name: string): string {
  return normalize(name).join(' ');
}

/** The same words, whatever the spelling marks. */
export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b);
}

/** Guesses the category from the name. `known` are items already on the list: a choice made there is repeated. */
export function guessCategory(name: string, known: { name: string; category: string }[] = []): string {
  const words = normalize(name);
  const same = known.findLast((item) => normalize(item.name).join(' ') === words.join(' '));
  if (same && words.length) return same.category;

  // "Frozen" describes whatever came before it, so it counts wherever it stands.
  if (words.some((word) => /^קפוא(ה|ימ|ות)?$/.test(word))) return 'frozen';
  for (let start = 0; start < words.length; start++) {
    for (let length = Math.min(longest, words.length - start); length > 0; length--) {
      const phrase = words.slice(start, start + length).join(' ');
      const found = PHRASES.get(phrase) ?? PHRASES.get(phrase.replace(/^[הול](?=.{3})/, ''));
      if (found) return found;
    }
  }
  return 'other';
}
