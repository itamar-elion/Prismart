// A made-up household of two, over a year, to see how good the suggestions are: `npm run simulate -w mobile`.
//
// They answer most suggestions: "add" when the product is nearly gone, "still have some" when it is not. The answer only
// takes the line off the screen. What they buy comes from what is left in the cupboard, day by day, and never from the
// suggestions, so a suggestion is right only if they went and bought the product anyway.
import { pathToFileURL } from 'node:url';
import { nameKey } from '../src/list/categories.ts';
import { DAY, MIN_PURCHASES, suggest } from '../src/runout/suggest.ts';
import type { Dismissal, Purchase } from '../src/runout/suggest.ts';

type Product = {
  name: string;
  days: number; // how long one lasts
  buys?: number; // how many at a time
  steady?: number; // 0: the same every day; 1: very uneven
  spoils?: number; // thrown away after so many days
  from?: number; // first and last day of the year on which they want it
  until?: number;
  chance?: number; // of buying it when it is out; low for what is bought on a whim
};

const PRODUCTS: Product[] = [
  { name: 'חלב', days: 3.5, buys: 2, steady: 0.2, spoils: 9 }, { name: 'קוטג׳', days: 6, steady: 0.4, spoils: 12 },
  { name: 'ביצים', days: 9, steady: 0.4 }, { name: 'לחם', days: 4, steady: 0.4, spoils: 6 },
  { name: 'חלה', days: 7, steady: 0.1, spoils: 4, chance: 0.8 }, { name: 'גבינה צהובה', days: 10, steady: 0.4, spoils: 16 },
  { name: 'יוגורט', days: 1.4, buys: 6, steady: 0.5, spoils: 18 }, { name: 'חמאה', days: 24, steady: 0.5 },
  { name: 'גבינה לבנה', days: 9, steady: 0.5, spoils: 14 }, { name: 'שמנת מתוקה', days: 16, steady: 1, chance: 0.4 },
  { name: 'עגבניות', days: 6, steady: 0.4, spoils: 8 }, { name: 'מלפפונים', days: 6, steady: 0.4, spoils: 8 },
  { name: 'בצל', days: 13, steady: 0.5 }, { name: 'בננות', days: 6, steady: 0.5, spoils: 7 },
  { name: 'תפוחים', days: 9, steady: 0.7, spoils: 18 }, { name: 'תפוחי אדמה', days: 14, steady: 0.7 },
  { name: 'לימונים', days: 15, steady: 0.7 }, { name: 'גזר', days: 13, steady: 0.6 },
  { name: 'חסה', days: 7, steady: 0.8, spoils: 6, chance: 0.6 }, { name: 'אבטיח', days: 6, steady: 0.5, spoils: 7, from: 150, until: 245 },
  { name: 'תותים', days: 6, steady: 0.7, spoils: 5, from: 0, until: 85, chance: 0.6 }, { name: 'חזה עוף', days: 7, steady: 0.5 },
  { name: 'בשר טחון', days: 14, steady: 0.8, chance: 0.6 }, { name: 'פילה סלמון', days: 20, steady: 0.9, chance: 0.4 },
  { name: 'חומוס', days: 8, steady: 0.5, spoils: 12 }, { name: 'פסטה', days: 9, buys: 3, steady: 0.6 },
  { name: 'אורז', days: 32, steady: 0.4 }, { name: 'שמן זית', days: 42, steady: 0.3 }, { name: 'קפה', days: 21, steady: 0.2 },
  { name: 'סוכר', days: 75, steady: 0.4 }, { name: 'קמח', days: 45, steady: 0.9 }, { name: 'טונה', days: 6, buys: 4, steady: 0.7 },
  { name: 'רסק עגבניות', days: 11, buys: 3, steady: 0.8 }, { name: 'קורנפלקס', days: 14, steady: 0.4 },
  { name: 'שוקולד', days: 7, steady: 0.9, chance: 0.5 }, { name: 'במבה', days: 9, steady: 0.9, chance: 0.4 },
  { name: 'סודה', days: 1.3, buys: 6, steady: 0.4 }, { name: 'יין אדום', days: 18, steady: 1, chance: 0.4 },
  { name: 'נייר טואלט', days: 34, steady: 0.2 }, { name: 'סבון כלים', days: 30, steady: 0.3 },
  { name: 'אבקת כביסה', days: 48, steady: 0.2 }, { name: 'שקיות אשפה', days: 36, steady: 0.2 },
  { name: 'שמפו', days: 44, steady: 0.2 }, { name: 'משחת שיניים', days: 40, steady: 0.2 },
  { name: 'אוכל לחתול', days: 7, buys: 2, steady: 0.1, until: 200 }, { name: 'קפסולות קפה', days: 10, steady: 0.2, from: 120 },
];

/** Random numbers that repeat for the same seed. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Score = {
  suggestions: number; right: number; late: number; wrong: number; wrongAndFull: number;
  purchases: number; caught: number; missed: number; daysWithLine: number; most: number;
};

const START = Date.UTC(2026, 0, 1);
const DAYS = 365;
/** "Within a few days". */
const SOON = 4;

export function simulate(seed: number, options: { shownOnly?: number } = {}): Score {
  const chance = random(seed);
  const between = (low: number, high: number) => low + (high - low) * chance();
  const shownOnly = options.shownOnly ?? 3;

  const homes = PRODUCTS.map((product) => ({
    ...product, days: product.days * between(0.75, 1.3), left: chance() < 0.5 ? between(0, product.buys ?? 1) : 0, age: 0,
  }));
  const trips = [between(140, 180), between(200, 240)].map(Math.floor).map((day, i) => ({ day, days: i ? 14 : 6 }));
  const away = (day: number) => trips.some((trip) => day >= trip.day && day < trip.day + trip.days);
  const holiday = (day: number) => (day >= 90 && day < 98) || (day >= 254 && day < 278);
  const weekday = Math.floor(between(0, 7));
  let nextTrip = weekday;

  const purchases: Purchase[] = [];
  const real: { name: string; day: number; counted: boolean }[] = []; // counted: it had history enough to be guessed
  const dismissals: Dismissal[] = [];
  const open = new Map<string, number>(); // what they added, and when
  const shown = new Map<string, { name: string; day: number; full: boolean }>();
  const asked: { name: string; day: number; full: boolean }[] = [];
  let daysWithLine = 0;
  let most = 0;

  for (let day = 0; day < DAYS; day++) {
    // Morning: what is shown, before anything is bought today.
    const now = START + day * DAY + 8 * 3_600_000;
    const all = suggest({ purchases, dismissals, open: [...open.keys()], now });
    const lines = all.slice(0, shownOnly);
    if (!away(day)) {
      if (lines.length) daysWithLine++;
      most = Math.max(most, all.length);
      for (const name of shown.keys()) if (!all.some((line) => nameKey(line.name) === name)) shown.delete(name);
      for (const line of lines) {
        const key = nameKey(line.name);
        const home = homes.find((one) => nameKey(one.name) === key);
        const wanted = !!home && day >= (home.from ?? 0) && day <= (home.until ?? DAYS);
        const full = !wanted || home.left > 0.35 * (home.buys ?? 1);
        if (!shown.has(key)) {
          const first = { name: key, day, full };
          shown.set(key, first);
          asked.push(first);
        }
        if (chance() > 0.6) continue; // not today
        if (full) dismissals.push({ id: `${dismissals.length}`, name: line.name, at: now });
        else open.set(key, day);
      }
    }

    for (const [key, since] of open) if (day - since > 14) open.delete(key);

    // The day: they eat, unless they are away, and more when there are guests.
    const guests = chance() < 0.07 ? 2 : 1;
    for (const home of homes) {
      home.age++;
      if (!away(day)) {
        const uneven = home.steady ?? 0.4;
        home.left -= (guests * (chance() < uneven * 0.5 ? 0 : between(1 - uneven, 1 + uneven)) / (1 - uneven * 0.5)) / home.days;
      }
      if (home.left < 0 || (home.spoils && home.age > home.spoils)) home.left = 0;
    }

    // Evening: the weekly shopping, a day early or late at times and skipped at others, and small trips between.
    if (away(day)) {
      if (day >= nextTrip) nextTrip += 7;
      continue;
    }
    const main = day >= nextTrip;
    if (main) nextTrip = weekday + 7 * (Math.round((day - weekday) / 7) + 1) + Math.round(between(-1.2, 1.2));
    const skipped = main && chance() < 0.06;
    const small = !main && chance() < 0.22;
    if ((!main && !small) || skipped) continue;
    for (const home of homes) {
      if (day < (home.from ?? 0) || day > (home.until ?? DAYS)) continue;
      const buys = home.buys ?? 1;
      // On the weekly shopping they look ahead a few days; on a small trip they get what is gone.
      const wanted = main ? home.left * home.days < between(1, 6) : home.left <= 0.02 && chance() < 0.45;
      if (!wanted || chance() > (home.chance ?? 0.92)) continue;
      const sale = buys < 4 && !home.spoils && chance() < 0.08 ? 2 : 1;
      const quantity = Math.max(1, Math.round(buys * (chance() < 0.15 ? between(0.5, 1.6) : 1) * (holiday(day) && chance() < 0.3 ? 2 : 1))) * sale;
      home.left += quantity;
      home.age = 0;
      const key = nameKey(home.name);
      // Some purchases are never ticked in the app.
      const before = purchases.filter((purchase) => nameKey(purchase.name) === key).length;
      open.delete(key);
      real.push({ name: key, day, counted: before >= MIN_PURCHASES });
      if (chance() < 0.05) continue;
      const name = chance() < 0.1 ? `${home.name.replace('׳', "'")} ` : home.name;
      purchases.push({ id: `${real.length}`, name, quantity, category: 'other', at: START + (day + between(0.65, 0.85)) * DAY });
    }
    // Things bought once.
    if (chance() < 0.4) {
      purchases.push({ id: `once${day}`, name: `פעם אחת ${day}`, quantity: 1, category: 'other', at: START + (day + 0.7) * DAY });
    }
  }

  const within = (ask: { name: string; day: number }, days: number) =>
    real.some(({ name, day }) => name === ask.name && day >= ask.day && day <= ask.day + days);
  // The last days of the year cannot show whether a suggestion was right.
  const judged = asked.filter(({ day }) => day <= DAYS - 8);
  const right = judged.filter((ask) => within(ask, SOON)).length;
  const late = judged.filter((ask) => !within(ask, SOON) && within(ask, 7)).length;
  const counted = real.filter((one) => one.counted);
  const caught = counted.filter((one) => asked.some((ask) => ask.name === one.name && ask.day <= one.day &&
    !real.some((other) => other.name === one.name && other.day >= ask.day && other.day < one.day))).length;
  return {
    suggestions: judged.length, right, late, wrong: judged.length - right - late,
    wrongAndFull: judged.filter((ask) => !within(ask, 7) && ask.full).length,
    purchases: counted.length, caught, missed: counted.length - caught, daysWithLine, most,
  };
}

export function simulateMany(households: number, options?: Parameters<typeof simulate>[1]): Score {
  const scores = Array.from({ length: households }, (_, i) => simulate(i + 1, options));
  const keys = Object.keys(scores[0]!) as (keyof Score)[];
  return Object.fromEntries(keys.map((key) =>
    [key, scores.reduce((sum, score) => sum + score[key], 0) / households])) as Score;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const households = Number(process.argv[2] ?? 100);
  const score = simulateMany(households);
  const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(0)}%`;
  console.log(`An average year of ${households} households:`);
  console.log(`  suggestions            ${score.suggestions.toFixed(0)}`);
  console.log(`  bought within 4 days   ${score.right.toFixed(0)} (${percent(score.right, score.suggestions)})`);
  console.log(`  bought in 5 to 7 days  ${score.late.toFixed(0)} (${percent(score.late, score.suggestions)})`);
  console.log(`  wrong                  ${score.wrong.toFixed(0)} (${percent(score.wrong, score.suggestions)}): ` +
    `${score.wrongAndFull.toFixed(0)} with plenty left, the others nearly gone but not bought that week`);
  console.log(`  purchases to guess     ${score.purchases.toFixed(0)}, suggested before ${score.caught.toFixed(0)} ` +
    `(${percent(score.caught, score.purchases)}), missed ${score.missed.toFixed(0)}`);
  console.log(`  days with a line       ${score.daysWithLine.toFixed(0)}, at most ${score.most.toFixed(0)} waiting at once`);
}
