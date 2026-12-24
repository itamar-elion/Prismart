// Hebrew as shopping lists and price files write it.

const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

/** The words of a name as they are compared. The same as `plain_words` in the database, step by step. */
export function plain(text: string): string {
  return text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7'"`´׳״’‘”“]/g, '')
    .replace(/[ךםןףץ]/g, (letter) => FINALS[letter]!)
    .replace(/יי/g, 'י')
    .replace(/וו/g, 'ו')
    .replace(/(?<!\d\s?)%\s*(\d+(\.\d+)?)/g, '$1% ')
    .replace(/(\d)\s+%/g, '$1%')
    .replace(/([\d%])([a-zא-ת])/g, '$1 $2')
    .replace(/([a-zא-ת])(\d)/g, '$1 $2')
    .replace(/[^0-9a-zא-ת%.]+|\.(?!\d)|(?<!\d)\.|(?<!\d)%/g, ' ')
    .replace(/ +/g, ' ')
    .trim();
}

const list = (text: string) => text.split(',').map(plain).filter(Boolean);

// Forms of one noun, the usual one first. A name on the list becomes the first form, so these must never be two
// different things to buy. The rules of Hebrew are not used for that: "ביצה" and "ביצים" are the same shopping, but
// "תפוח" and "תפוחי אדמה" are not, and the ה of "הודו" is not "the".
const FORMS = `עגבניות, עגבניה / מלפפונים, מלפפון / בצל, בצלים / תפוחי אדמה, תפוח אדמה, תפוא, תפודים, תפוד / תפוחים, תפוח /
  בננות, בננה / לימון, לימונים / גזר, גזרים / פלפל, פלפלים / חציל, חצילים / קישואים, קישוא / בטטה, בטטות / אבוקדו /
  תפוזים, תפוז / קלמנטינות, קלמנטינה / אגס, אגסים / אפרסק, אפרסקים / שזיפים, שזיף / תות, תותים / פטריות, פטריה / חסה, חסות /
  ביצים, ביצה / חלב / לחם, לחמים / חלה, חלות / פיתות, פיתה / לחמניות, לחמניה / יוגורט, יוגורטים / גבינה, גבינות / חמאה /
  אורז / פסטה, פסטות / קמח / סוכר / מלח / שמן / קפה / תה / מים / קולה / שוקולד, שוקולדים / חיתולים, חיתול / מגבונים, מגבון /
  שמפו / במבה, במבות / ביסלי / טונה / טחינה / חומוס / קטשופ / קורנפלקס / סבון / שניצל, שניצלים / נקניקיות, נקניקיה /
  בירה, בירות / מיץ, מיצים / עוגיות, עוגיה / קוטג / שמנת / דבש / אקונומיקה / ספוגים, ספוג / מפיות, מפית`
  .split('/').map(list);

const USUAL = new Map(FORMS.flatMap((forms) => forms.map((form) => [form, forms[0]!] as const)));
const OTHERS = new Map(FORMS.map((forms) => [forms[0]!, forms] as const));

// The chains' ways of writing what people call by another name. For searching only.
const ALSO = new Map(`ביצים: ביצי / קולה: קוקה קולה, פפסי קולה / מים: מי עדן, מים מינרלים, נביעות / סבון כלים: נוזל כלים, נוזל לכלים /
  גבינה צהובה: גב צהובה, גבינת עמק, גב עמק / גבינה לבנה: גב לבנה / קוטג: גבינת קוטג / פסטה: ספגטי, פנה / קפה: קפה טורקי, נס קפה /
  נס קפה: קפה נמס / קפה נמס: נס קפה / שמנת מתוקה: שמנת להקצפה / נייר סופג: מגבות נייר / נוזל כביסה: גל כביסה, גל לכביסה /
  גל כביסה: נוזל כביסה / שקיות זבל: שקיות אשפה / שקיות אשפה: שקיות זבל / טישו: ממחטות, ממחטות נייר / עוף טחון: עוף טחון, בשר עוף טחון /
  גבינת שמנת: גב שמנת / שישיית מים: מים מינרלים, מי עדן / לחם: לחם אחיד / צהובה: גבינה צהובה, גב צהובה / חומוס: סלט חומוס /
  מגבונים: מגבוני / חיתולים: חיתולי / פלפל אדום: גמבה אדומה, גמבה / גמבה: פלפל אדום / אבקת כביסה: אבקה לכביסה /
  חלב סויה: משקה סויה / חלב שקדים: משקה שקדים / חלב שיבולת שועל: משקה שיבולת שועל / שוקולד למריחה: ממרח שוקולד, ממרח השחר, השחר העולה /
  מלפפונים חמוצים: מלפפון חמוץ, מלפפון במלח, מלפפונים במלח, מלפפון בחומץ, מלפפונים בחומץ /
  מלפפונים חמוץ: מלפפונים חמוצים, מלפפון חמוץ, מלפפון במלח, מלפפונים במלח, מלפפון בחומץ, מלפפונים בחומץ /
  שקיות סנדוויץ: שקיות סנדביץ, שקיות סנדוויצים, שקיות סנדביצים, שקיות אוכל / נייר כסף: רדיד אלומיניום /
  אוכל לחתולים: מזון לחתולים, מזון לחתול, מזון חתולים / אוכל לכלבים: מזון לכלבים, מזון לכלב, מזון כלבים`
  .split('/').map((entry) => {
    const [name = '', others = ''] = entry.split(':');
    return [plain(name), list(others)] as const;
  }));

/** Joins what is one thing in two words, writes nouns in their usual form, and drops "the" from a noun it knows. */
export function usualWords(text: string): string[] {
  const words = plain(text).split(' ').filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const two = `${words[i]} ${words[i + 1] ?? ''}`;
    if (USUAL.has(two)) {
      out.push(USUAL.get(two)!);
      i++;
      continue;
    }
    const word = words[i]!;
    out.push(USUAL.get(word) ?? (word.startsWith('ה') ? USUAL.get(word.slice(1)) : undefined) ?? word);
  }
  return out;
}

/** Ways to write one word, by the endings that nouns take. They only widen a search that a person then chooses from. */
function endings(word: string): string[] {
  const known = OTHERS.get(word);
  if (known) return known;
  if (!/^[א-ת]{4,}$/.test(word)) return [word];
  if (word.endsWith('ות')) return [word, `${word.slice(0, -2)}ה`, word.slice(0, -2)];
  if (word.endsWith('ימ')) return [word, word.slice(0, -2), `${word.slice(0, -1)}`];
  // "גלידה" is sold as "גלידת וניל".
  if (word.endsWith('ה')) return [word, `${word.slice(0, -1)}ות`, `${word.slice(0, -1)}ת`];
  return [word, `${word}ימ`, `${word}ות`];
}

/** The terms for `search_products`: every one must be in the name, each in any of its forms. */
export function termsOf(words: string[]): string[][] {
  const whole = ALSO.get(words.join(' '));
  // A name with a synonym is searched as one phrase, or "סבון כלים" could never find "נוזל לכלים".
  if (whole) return [[...new Set([...(words.length === 1 ? endings(words[0]!) : [words.join(' ')]), ...whole])]];
  return words.slice(0, 8).map(endings);
}
