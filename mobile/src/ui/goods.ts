// A small picture for each item of a basket: by its name when the thing is well known, otherwise by its category.

/** Two shapes on a square of 24. */
export type Good = { body: string; tint: string; detail: string; detailTint: string };

const good = (body: string, tint: string, detail: string, detailTint: string): Good => ({ body, tint, detail, detailTint });

const CARTON = good('M6 9L9 4H15L18 9V22H6Z', '#3F86D1', 'M6 13H18V18H6Z', '#FFFFFF');
const EGGS = good('M2 14H22L20 21H4Z', '#B98B4E', 'M3.5 14a2.8 6 0 0 1 5.6 0Z M9.2 14a2.8 6 0 0 1 5.6 0Z M14.9 14a2.8 6 0 0 1 5.6 0Z', '#F0CDA2');
const TUB = good('M4 8H20L18 21H6Z', '#7CC4C0', 'M3 5H21V9H3Z', '#1F8F9C');
const CHEESE = good('M2 16L18 5Q22 9 22 14V21H2Z', '#F5B93A', 'M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z M15 12a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0Z', '#D9730F');
const JAR = good('M5 7H19V22H5Z', '#7A4A2B', 'M6 3H18V7H6Z M5 12H19V17H5Z', '#F2902B');
const PACK = good('M5 3H19L18 6V18L19 22H5L6 18V6Z', '#2F62B5', 'M9 8H15V17H9Z', '#FFE3A0');
const SACK = good('M5 5Q12 2 19 5L20 21Q12 23 4 21Z', '#D9CBA6', 'M8 9H16V16H8Z', '#3C9150');
const OIL = good('M10 2H14V7Q18 10 18 13V22H6V13Q6 10 10 7Z', '#7E9A2E', 'M6 14H18V19H6Z', '#F6EDC8');
const SNACK = good('M4 4L6 3L8 4L10 3L12 4L14 3L16 4L18 3L20 4V21L18 22L16 21L14 22L12 21L10 22L8 21L6 22L4 21Z', '#F7C52B', 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z', '#DF432E');
const CAN = good('M5 5H19V21H5Z', '#C93620', 'M4 4H20V7H4Z M4 19H20V22H4Z', '#A9ADBD');
const ROLL = good('M4 7Q12 3 20 7V19Q12 23 4 19Z', '#C9D8EC', 'M8.5 7a3.5 1.6 0 1 0 7 0a3.5 1.6 0 1 0-7 0Z', '#6F88AB');
const SOAP = good('M10 2H15V5H13V8Q18 9 18 13V22H6V13Q6 9 10 8Z', '#2FA3BE', 'M8 13H16V18H8Z', '#FFFFFF');
const FRUIT = good('M12 8C7 4 3 8 3 13C3 18 7 22 12 21C17 22 21 18 21 13C21 8 17 4 12 8Z', '#DF432E', 'M12 8Q12 3 17 2Q17 7 12 8Z', '#3C9150');
const MEAT = good('M4 10Q6 3 14 4Q22 5 21 13Q20 20 12 20Q3 20 4 10Z', '#D4574A', 'M11 10a3 2.6 0 1 0 6 0a3 2.6 0 1 0-6 0Z', '#FBE4D8');
const LOAF = good('M3 11Q3 6 8 6H16Q21 6 21 11Q21 13 20 14V21H4V14Q3 13 3 11Z', '#C98B45', 'M7 9L9 13H11L9 9Z M12 9L14 13H16L14 9Z', '#F0CDA2');
const ICE = good('M7 9Q7 2 12 2Q17 2 17 9V17H7Z', '#6DB1EA', 'M11 17H13V22H11Z', '#B98B4E');
const BOTTLE = good('M10 2H14V6Q17 9 17 12V22H7V12Q7 9 10 6Z', '#5BAFD6', 'M7 13H17V18H7Z', '#1D6FB8');
const TUBE = good('M6 3H18L16 18H8Z', '#B8478F', 'M9 18H15V22H9Z', '#F3C7E1');
const DIAPER = good('M3 7H21V11Q15 13 14 19H10Q9 13 3 11Z', '#A9CBEF', 'M3 7H7V10H3Z M17 7H21V10H17Z', '#F5B93A');
const BONE = good('M7 10a3 3 0 1 0-3 3a3 3 0 1 0 3 3H17a3 3 0 1 0 3-3a3 3 0 1 0-3-3Z', '#E0B77C', 'M9 12H15V14H9Z', '#B98B4E');
const BOX = good('M4 8H20V21H4Z', '#C79A63', 'M10 8H14V14H10Z M3 5H21V9H3Z', '#A5773F');

/** The first that fits. Only what looks nothing like the rest of its category. */
const BY_NAME: [RegExp, Good][] = [
  [/ביצ(ים|ה)/, EGGS], [/קוטג|יוגורט|שמנת|לבנה|גבינה לבנה|מעדן/, TUB], [/גבינ|צהובה|מוצרלה|פרמזן|בולגרית|חמאה/, CHEESE],
  [/שמן|חומץ/, OIL], [/קפה|קקאו|ריבה|דבש|נוטלה|ממרח/, JAR], [/רסק|שימורי|טונה|תירס/, CAN], [/אורז|קמח|סוכר|עדשים|מלח/, SACK],
  [/נייר|מגבות|מפיות/, ROLL],
];

const BY_CATEGORY: Record<string, Good> = {
  produce: FRUIT, meat: MEAT, bread: LOAF, dairy: CARTON, deli: TUB, frozen: ICE, pantry: PACK, snacks: SNACK, drinks: BOTTLE,
  cleaning: SOAP, care: TUBE, baby: DIAPER, pets: BONE,
};

export function goodOf({ name, category }: { name: string; category: string }): Good {
  // "מלח למדיח" and "תירס טרי" are not what stands in the pantry.
  const named = ['dairy', 'pantry', 'cleaning'].includes(category) ? BY_NAME.find(([words]) => words.test(name))?.[1] : undefined;
  return named ?? BY_CATEGORY[category] ?? BOX;
}

/** How many things a drawn basket holds. */
export const ROOM = 12;

/**
 * What to draw for a basket of any size: with more items than there is room for, a sample that keeps the share of what is
 * missing, and shows at least one missing thing and one that is there.
 */
export function sample<T>(there: T[], missing: T[], room = ROOM): { there: T[]; missing: T[] } {
  const all = there.length + missing.length;
  if (all <= room) return { there, missing };
  const gone = missing.length && Math.min(Math.max(1, Math.round((missing.length / all) * room)), there.length ? room - 1 : room);
  const some = (list: T[], count: number) => Array.from({ length: Math.min(count, list.length) }, (_, i) => list[Math.floor((i * list.length) / count)]!);
  return { there: some(there, room - gone), missing: some(missing, gone) };
}

export type Spot = { x: number; y: number; size: number };

/** Where each of `count` things stands, on a square of 100: from the bottom up, the last row rising over the rim. */
export function spots(count: number): Spot[] {
  const low = Math.floor(count / 3);
  const middle = Math.floor((count - low) / 2);
  const rows: [number, number, number, number][] = [[low, 77, 15.5, 60], [middle, 59.5, 17.5, 70], [count - low - middle, 30, 21, 80]];
  return rows.flatMap(([many, y, size, wide]) => Array.from({ length: many }, (_, i) => (
    { x: 50 - wide / 2 + (wide / many) * (i + 0.5) - size / 2, y, size })));
}
