// Guesses what is about to run out from what was bought before. Pure arithmetic: no learning service and no cost.
//
// For each product: the days between purchases, for the amount bought, give a usual gap and how much it varies. A
// product is worth asking about when its usual gap has about passed and it would normally be bought in the next days.

import { amountOf, comparableAmount, itemKey } from '@prismart/match';

export type Purchase = { id: string; name: string; quantity: number; category: string; at: number };
export type Dismissal = { id: string; name: string; at: number };

export type Suggestion = {
  key: string; // the product, as `group` names it
  name: string;
  quantity: number;
  category: string;
  out: number; // when it probably ran out, in milliseconds
  sure: number; // 0 to 1: how likely it is to be bought within the next days
};

type Input = {
  purchases: Purchase[];
  dismissals?: Dismissal[];
  /** Names still to buy. */
  open?: string[];
  now: number;
  /** Which names are the same product. */
  group?: (name: string) => string;
};

export const DAY = 86_400_000;
export const MIN_PURCHASES = 3;

/** Below this a suggestion is wrong too often to be worth a line on the screen. Chosen with tests/simulate.ts. */
const MIN_SURE = 0.8;
/** The share of the usual gap that must pass before saying that something is probably out. */
const DUE = 0.85;
/** After this the product is no longer bought, or is bought elsewhere. A week late is still only a skipped shopping. */
const gone = (gap: number) => Math.max(1.6 * gap, gap + 7 * DAY);
/** Only the latest gaps count, so that a new habit replaces an old one. */
const GAPS = 8;
/** Purchases closer than this are one: two people, or two shops on one round. */
const SAME_TRIP = DAY;
/** How far ahead "the next days" goes: until the next shopping, and further for what lasts long. */
const AHEAD_DAYS = 4;
const ahead = (gap: number) => Math.max(AHEAD_DAYS * DAY, 0.3 * gap);

/** itemKey, remembered: the same few names come back hundreds of times in a year. */
const itemKeys = new Map<string, string>();
export function sameItem(name: string): string {
  const key = itemKeys.get(name) ?? itemKey(name);
  itemKeys.set(name, key);
  return key;
}

/** Whether it was bought by weight, remembered like the keys. */
const weighed = new Map<string, boolean>();
function isWeighed({ name, quantity }: Purchase): boolean {
  const key = `${quantity} ${name}`;
  const known = weighed.get(key) ?? amountOf({ name, quantity }).unit === 'kilo';
  weighed.set(key, known);
  return known;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Time as the kitchen feels it. When the household bought nothing at all for much longer than usual, it was away, and
 * the part beyond an ordinary break is taken out, so that a holiday does not look like everything lasting longer.
 */
function kitchenClock(purchases: Purchase[], now: number): (at: number) => number {
  const times = [...purchases.map(({ at }) => at), now].sort((a, b) => a - b);
  const breaks = times.slice(1).map((at, i) => at - times[i]!).filter((gap) => gap > DAY / 2);
  const longest = Math.max(10 * DAY, breaks.length ? 2.5 * median(breaks) : 0);
  const away = times.slice(1).flatMap((end, i) => (end - times[i]! > longest ? [{ from: times[i]! + longest, end }] : []));
  return (at) => at - away.reduce((sum, { from, end }) => sum + Math.max(0, Math.min(at, end) - from), 0);
}

/**
 * How much of the week's shopping falls in the next days, against an even week: 1.5 before the big weekly shopping, less
 * than 1 right after it. Asking then is early for whoever shops once a week, however empty the shelf.
 */
function shoppingAhead(purchases: Purchase[], now: number): number {
  const days = Array.from({ length: 7 }, () => 2); // even, until enough was bought to say otherwise
  for (const { at } of purchases) if (at > now - 56 * DAY) days[((Math.floor((at - now) / DAY) % 7) + 7) % 7]!++;
  const sum = (some: number[]) => some.reduce((total, count) => total + count, 0);
  return sum(days.slice(0, AHEAD_DAYS)) / sum(days) / (AHEAD_DAYS / 7);
}

type Habit = { gap: number; spread: number };

/** The usual gap after buying `quantity`, and how much it varies: 0.2 is about a fifth either way. */
function habit(trips: { at: number; quantity: number }[], quantity: number): Habit {
  const gaps = trips.slice(1).map((trip, i) => ({ days: trip.at - trips[i]!.at, quantity: trips[i]!.quantity })).slice(-GAPS);
  // Twice the milk lasts twice as long, but two kinds of yoghurt may just be eaten faster. Whichever explains the
  // gaps better is used, and between the two when neither clearly does.
  const fits = [1, 0.5, 0].map((power) => {
    const logs = gaps.map((gap) => Math.log(gap.days / gap.quantity ** power));
    const middle = median(logs);
    // One missed or forgotten purchase must not make a regular product look irregular.
    const errors = logs.map((log) => Math.min(Math.abs(log - middle), 0.7) ** 2);
    // A few gaps that happen to agree prove little, so the spread starts from that of an irregular product.
    const spread = Math.sqrt((0.5 ** 2 + errors.reduce((sum, error) => sum + error, 0)) / gaps.length);
    return { gap: Math.exp(middle) * quantity ** power, spread };
  });
  return fits.reduce((best, fit) => (fit.spread < best.spread * 0.95 ? fit : best));
}

/** The chance that a gap is over by `passed`: log-logistic, which allows for the odd very long one. */
function over({ gap, spread }: Habit, passed: number): number {
  return passed <= 0 ? 0 : 1 / (1 + (gap / passed) ** (Math.PI / Math.sqrt(3) / spread));
}

/**
 * "Still have some" is respected for a third of the usual gap, and twice as long each time it is said again. It is
 * forgotten when the product is bought right after, or twice without anybody saying it again.
 */
function quietUntil(dismissed: number[], bought: number[], gap: number): number {
  let until = 0;
  let last = -Infinity;
  let streak = 0;
  for (const at of [...dismissed].sort((a, b) => a - b)) {
    if (at - last < DAY) continue; // both of them said so
    last = at;
    const before = until;
    if (bought.filter((time) => time > before && time < at).length >= 2) streak = 0;
    if (bought.some((time) => time > at && time <= at + 3 * DAY)) {
      streak = 0;
      continue;
    }
    streak++;
    until = Math.max(until, at + Math.min(Math.max(2 * DAY, gap / 3) * 2 ** (streak - 1), Math.max(4 * gap, 60 * DAY)));
  }
  return until;
}

/** What to ask about now, the most certain first. */
export function suggest({ purchases, dismissals = [], open = [], now, group = sameItem }: Input): Suggestion[] {
  const past = purchases.filter(({ at }) => at <= now).sort((a, b) => a.at - b.at);
  const clock = kitchenClock(past, now);
  const onList = new Set(open.map(group));

  const pace = shoppingAhead(past, now);
  const products = new Map<string, Purchase[]>();
  for (const purchase of past) {
    const key = group(purchase.name);
    if (!key || onList.has(key)) continue;
    const known = products.get(key);
    if (known) known.push(purchase);
    else products.set(key, [purchase]);
  }
  const dismissed = new Map<string, number[]>();
  for (const { name, at } of dismissals) dismissed.set(group(name), [...(dismissed.get(group(name)) ?? []), at]);

  const found: Suggestion[] = [];
  for (const [key, bought] of products) {
    const trips: { at: number; quantity: number }[] = [];
    let start = -Infinity;
    // What was once counted and once weighed is all counted by the piece, so that a kilogram and eight tomatoes are one habit.
    const isMixed = bought.some(isWeighed);
    for (const one of bought) {
      const { at } = one;
      const amount = Math.max(isMixed ? comparableAmount(one) : one.quantity, 0.01);
      if (at - start < SAME_TRIP) trips.at(-1)!.quantity += amount;
      else {
        trips.push({ at: clock(at), quantity: amount });
        start = at;
      }
    }
    if (trips.length < MIN_PURCHASES) continue;

    const last = trips.at(-1)!;
    const usual = habit(trips, last.quantity);
    const passed = clock(now) - last.at;
    if (passed < DUE * usual.gap || passed > gone(usual.gap)) continue;
    if (now < quietUntil(dismissed.get(key) ?? [], bought.map(({ at }) => at), usual.gap)) continue;

    // Once late, it does not become less certain by staying late.
    const by = Math.min(passed, 1.1 * usual.gap);
    const still = (1 - over(usual, by + ahead(usual.gap))) / (1 - over(usual, by));
    const sure = 1 - still ** pace;
    if (sure < MIN_SURE) continue;
    const latest = bought.at(-1)!;
    found.push({
      key, name: latest.name, category: latest.category, sure,
      quantity: isMixed ? latest.quantity : usualQuantity(trips.slice(-5).map((trip) => trip.quantity)),
      out: now - passed + usual.gap,
    });
  }
  return found.sort((a, b) => b.sure - a.sure || a.key.localeCompare(b.key));
}

/** The quantity bought most often, the latest of equals. */
function usualQuantity(quantities: number[]): number {
  const count = (value: number) => quantities.filter((other) => other === value).length;
  return quantities.reduce((best, value) => (count(value) >= count(best) ? value : best));
}
