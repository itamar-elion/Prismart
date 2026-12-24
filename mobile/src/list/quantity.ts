// A number before one of these is a size or part of a name, not how many to buy.
const NOT_A_COUNT = /^(?:ליטר|ל|מ|מל|מ"ל|מ״ל|גרם|גר|ג|קילו|קג|ק"ג|ק״ג|סמ|ס"מ|ס״מ|אחוז|אפ|ב|על)(?![א-ת])/;

/** "עגבניות ×2", as the app writes it itself. Not "3x2", which is a pack, or a Latin word that ends in x. */
const TIMES = /^(.*[^\sa-z\d×*])\s*[x×*]\s*([1-9]\d?)\s*$|^(.*\S)\s+[x×*]\s*([1-9]\d?)\s*$/i;

/** "2 מלפפונים" is two of "מלפפונים". Anything less clear is left as it was written. */
export function splitQuantity(text: string): { name: string; quantity: number | null } {
  const [, joined, few, apart, many] = TIMES.exec(text) ?? [];
  const before = joined ?? apart;
  if (before) return { name: before, quantity: Number(few ?? many) };
  const [, digits, rest] = /^\s*([1-9]\d?)\s+(?=[א-ת])(.+)$/.exec(text) ?? [];
  if (!digits || !rest || NOT_A_COUNT.test(rest)) return { name: text, quantity: null };
  return { name: rest, quantity: Number(digits) };
}

/** "חלב, ביצים, לחם" is three items. A comma inside a number is part of it: "קוטג׳ 1,5 ק״ג". */
export function splitItems(text: string): string[] {
  return text.split(/(?<!\d),|,(?!\d)|\n/).map((part) => part.trim()).filter(Boolean);
}
