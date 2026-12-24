// Invented places, for trying the suggestions before there is a real source. Never shown unless the app is started with
// EXPO_PUBLIC_SAMPLE_PLACES=1.
import { shopFor } from './places.ts';
import type { PlaceSource, Point } from './places.ts';

const AREAS: Record<string, Point> = {
  'ירושלים': { lat: 31.7784, lng: 35.2166 },
  'בית הכרם': { lat: 31.7799, lng: 35.1889 },
  'רחביה': { lat: 31.7737, lng: 35.2131 },
  'תלפיות': { lat: 31.7497, lng: 35.2226 },
  'גילה': { lat: 31.7314, lng: 35.1868 },
  'פסגת זאב': { lat: 31.8256, lng: 35.2415 },
};

// Metres north and east of wherever the search is, the rating and the reviews.
const SHOPS: [number, number, number, number][] = [
  [350, 200, 4.4, 180],
  [-600, 300, 4.7, 95],
  [150, -250, 4.6, 240],
  [900, -700, 4.9, 320],
  [100, 100, 5, 4], // too few reviews
  [-200, -500, 4.1, 60],
  [1500, 1200, 4.8, 410],
];

const TRIP: Point = { lat: 31.7512, lng: 35.2103 };

export const samplePlaces: PlaceSource = {
  credit: 'מקומות לדוגמה בלבד, לא חנויות אמיתיות.',
  trip: TRIP,
  locate: async (area) => Object.entries(AREAS).find(([name]) => area.startsWith(name))?.[1] ?? null,
  search: async (category, { lat, lng }) => SHOPS.map(([north, east, rating, reviews], index) => ({
    id: `${category} ${lat} ${lng} ${index}`,
    name: `${shopFor(category) ?? 'חנות'} לדוגמה ${index + (lat === TRIP.lat ? 11 : 1)}`,
    at: { lat: lat + north / 111_195, lng: lng + east / (111_195 * Math.cos((lat * Math.PI) / 180)) },
    rating, reviews,
  })),
};
