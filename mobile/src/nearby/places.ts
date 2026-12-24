// Which shops to suggest. Where they come from is a PlaceSource; everything decided about them is decided here.

export type Point = { lat: number; lng: number };

export type Place = {
  id: string;
  name: string;
  at: Point;
  /** Out of 5. */
  rating: number;
  reviews: number;
};

export type PlaceSource = {
  /** Shown under the places: whose they are. */
  credit: string;
  /** Where a neighbourhood, a city or a branch is. null: there is no such place. */
  locate: (text: string) => Promise<Point | null>;
  /** The shops that sell a category, around a point. */
  search: (category: string, around: Point) => Promise<Place[]>;
};

export type Suggested = Place & { from: 'home' | 'trip'; meters: number };

export type Suggestions =
  | { kind: 'places'; places: Suggested[] }
  | { kind: 'noArea' }
  | { kind: 'unknownArea' };

/** The kind of shop that sells each category. "Other" has none. */
const SHOPS: Record<string, string> = {
  produce: 'ירקנייה',
  meat: 'קצבייה',
  bread: 'מאפייה',
  dairy: 'חנות גבינות',
  deli: 'מעדנייה',
  frozen: 'חנות קפואים',
  pantry: 'חנות תבלינים',
  snacks: 'חנות פיצוחים',
  drinks: 'חנות משקאות',
  cleaning: 'חנות חומרי ניקוי',
  care: 'בית מרקחת',
  baby: 'חנות לתינוקות',
  pets: 'חנות לחיות מחמד',
};

export function shopFor(category: string): string | null {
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

/** The best few: near home or near the supermarket of the trip, whichever is closer. */
export function rank(found: Place[], near: { home: Point | null; trip: Point | null }): Suggestions {
  const close = [...new Map(found.map((place) => [place.id, place])).values()]
    .filter(({ reviews }) => reviews >= MIN_REVIEWS)
    .map((place): Suggested => {
      const home = near.home ? metersBetween(near.home, place.at) : Infinity;
      const trip = near.trip ? metersBetween(near.trip, place.at) : Infinity;
      return { ...place, from: home <= trip ? 'home' : 'trip', meters: Math.min(home, trip) };
    })
    .filter(({ meters }) => meters <= MAX_METERS);
  const score = ({ rating, meters }: Suggested) => rating - (meters / 1000) * STARS_PER_KM;
  return { kind: 'places', places: close.sort((a, b) => score(b) - score(a)).slice(0, MOST) };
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
    /** `area` is the household's, and `trip` the supermarket of the coming trip. Either may be empty. */
    async suggest(category: string, { area, trip: branch }: { area: string; trip: string }): Promise<Suggestions> {
      const locate = async (text: string) => (text ? once(`where ${text}`, () => source.locate(text)) : null);
      const [home, trip] = await Promise.all([locate(area), locate(branch)]);
      const around = [home, trip].filter((point) => point !== null);
      if (!around.length) return { kind: area ? 'unknownArea' : 'noArea' };
      const found = await Promise.all(around.map((point) => (
        once(`${category} ${point.lat} ${point.lng}`, () => source.search(category, point)))));
      return rank(found.flat(), { home, trip });
    },
  };
}

/** "4.7 (212 ביקורות) · כ־700 מ׳ מהבית" */
export function placeText({ rating, reviews, meters, from }: Suggested): string {
  const far = meters < 950 ? `${Math.max(1, Math.round(meters / 100)) * 100} מ׳` : `${(meters / 1000).toFixed(1)} ק״מ`;
  return `${rating.toFixed(1)} (${reviews} ביקורות) · כ־${far} ${from === 'home' ? 'מהבית' : 'מהסופר'}`;
}
