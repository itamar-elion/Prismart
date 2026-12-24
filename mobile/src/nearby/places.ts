// Which shops to suggest. Where they come from is a PlaceSource; everything decided about them is decided here.
import type { Kosher } from '../settings/settings.ts';

export type Point = { lat: number; lng: number };

export type Place = {
  id: string;
  name: string;
  at: Point;
  /** Out of 5. */
  rating: number;
  reviews: number;
  /** null: nobody knows. */
  kosher: 'no' | 'kosher' | 'mehadrin' | null;
};

export type PlaceSource = {
  /** Shown under the places: whose they are. */
  credit: string;
  /** The middle of a neighbourhood or a city. null: there is no such place. */
  locate: (area: string) => Promise<Point | null>;
  /** The shops that sell a category, around a point. */
  search: (category: string, around: Point) => Promise<Place[]>;
  /** The supermarket of the coming trip. The app doesn't know it before part 4 is connected, so only the samples have one. */
  trip?: Point;
};

export type Suggested = Place & { from: 'home' | 'trip'; meters: number };

export type Suggestions =
  /** `unknownKosher`: a place was left out only because nobody knows whether it is kosher. */
  | { kind: 'places'; places: Suggested[]; unknownKosher: boolean }
  | { kind: 'noArea' }
  | { kind: 'unknownArea' };

/** The kind of shop that sells each category. "Other" has none. */
const SHOPS: Record<string, { name: string; food: boolean }> = {
  produce: { name: 'ירקנייה', food: true },
  meat: { name: 'קצבייה', food: true },
  bread: { name: 'מאפייה', food: true },
  dairy: { name: 'חנות גבינות', food: true },
  deli: { name: 'מעדנייה', food: true },
  frozen: { name: 'חנות קפואים', food: true },
  pantry: { name: 'חנות תבלינים', food: true },
  snacks: { name: 'חנות פיצוחים', food: true },
  drinks: { name: 'חנות משקאות', food: true },
  cleaning: { name: 'חנות חומרי ניקוי', food: false },
  care: { name: 'בית מרקחת', food: false },
  baby: { name: 'חנות לתינוקות', food: false },
  pets: { name: 'חנות לחיות מחמד', food: false },
};

export function shopFor(category: string): { name: string; food: boolean } | null {
  return SHOPS[category] ?? null;
}

const MIN_REVIEWS = 20;
const MAX_METERS = 3000;
const MOST = 3;
/** How much rating a kilometre is worth: a shop one kilometre farther has to be rated half a star higher. */
const STARS_PER_KM = 0.5;

export function metersBetween(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function allowed({ kosher }: Place, wanted: Kosher): boolean {
  return wanted === 'any' || kosher === 'mehadrin' || (wanted === 'kosher' && kosher === 'kosher');
}

/** The best few: near home or near the supermarket of the trip, whichever is closer. */
export function rank(found: Place[], near: { home: Point | null; trip: Point | null }, wanted: Kosher): Suggestions {
  const close = [...new Map(found.map((place) => [place.id, place])).values()]
    .filter(({ reviews }) => reviews >= MIN_REVIEWS)
    .map((place): Suggested => {
      const home = near.home ? metersBetween(near.home, place.at) : Infinity;
      const trip = near.trip ? metersBetween(near.trip, place.at) : Infinity;
      return { ...place, from: home <= trip ? 'home' : 'trip', meters: Math.min(home, trip) };
    })
    .filter(({ meters }) => meters <= MAX_METERS);
  const score = ({ rating, meters }: Suggested) => rating - (meters / 1000) * STARS_PER_KM;
  return {
    kind: 'places',
    places: close.filter((place) => allowed(place, wanted)).sort((a, b) => score(b) - score(a)).slice(0, MOST),
    unknownKosher: wanted !== 'any' && close.some(({ kosher }) => kosher === null),
  };
}

export type Finder = ReturnType<typeof openFinder>;

/** Answers are kept while the app is open, because a real source charges for each question. A failure is not kept. */
export function openFinder(source: PlaceSource) {
  const asked = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, ask: () => Promise<T>): Promise<T> => {
    const known = asked.get(key) as Promise<T> | undefined;
    if (known) return known;
    const answer = ask();
    asked.set(key, answer);
    answer.catch(() => asked.delete(key));
    return answer;
  };
  return {
    credit: source.credit,
    async suggest(category: string, { area, kosher }: { area: string; kosher: Kosher }): Promise<Suggestions> {
      const trip = source.trip ?? null;
      const home = area ? await once(`area ${area}`, () => source.locate(area)) : null;
      const around = [home, trip].filter((point) => point !== null);
      if (!around.length) return { kind: area ? 'unknownArea' : 'noArea' };
      const found = await Promise.all(around.map((point) => (
        once(`${category} ${point.lat} ${point.lng}`, () => source.search(category, point)))));
      return rank(found.flat(), { home, trip }, shopFor(category)?.food ? kosher : 'any');
    },
  };
}

/** "4.7 (212 ביקורות) · כ־700 מ׳ מהבית · כשר" */
export function placeText({ rating, reviews, meters, from, kosher }: Suggested): string {
  const far = meters < 950 ? `${Math.max(1, Math.round(meters / 100)) * 100} מ׳` : `${(meters / 1000).toFixed(1)} ק״מ`;
  return [
    `${rating.toFixed(1)} (${reviews} ביקורות)`,
    `כ־${far} ${from === 'home' ? 'מהבית' : 'מהסופר'}`,
    kosher === 'mehadrin' ? 'כשר למהדרין' : kosher === 'kosher' ? 'כשר' : '',
  ].filter(Boolean).join(' · ');
}
