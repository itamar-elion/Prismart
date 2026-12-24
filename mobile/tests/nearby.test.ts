import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATEGORIES } from '../src/list/categories.ts';
import { metersBetween, openFinder, placeText, rank, shopFor } from '../src/nearby/places.ts';
import type { Place, PlaceSource, Point, Suggestions } from '../src/nearby/places.ts';
import { samplePlaces } from '../src/nearby/sample.ts';

const home: Point = { lat: 31.78, lng: 35.2 };
const north = (meters: number, from = home): Point => ({ lat: from.lat + meters / 111_195, lng: from.lng });
const trip = north(10_000);
const shop = (id: string, meters: number, more: Partial<Place> = {}): Place => (
  { id, name: id, at: north(meters), rating: 4.5, reviews: 100, kosher: 'kosher', ...more });
const names = (found: Suggestions) => (found.kind === 'places' ? found.places.map(({ name }) => name) : found.kind);
const atHome = { home, trip: null };

test('the distance is in metres', () => {
  assert.ok(Math.abs(metersBetween(home, north(1000)) - 1000) < 1);
  assert.equal(metersBetween(home, home), 0);
});

test('a kilometre is worth half a star', () => {
  assert.deepEqual(names(rank([shop('far', 1200), shop('near', 200)], atHome, 'any')), ['near', 'far']);
  assert.deepEqual(names(rank([shop('near', 200, { rating: 4 }), shop('far', 1200, { rating: 4.6 })], atHome, 'any')), ['far', 'near']);
  assert.deepEqual(names(rank([shop('near', 200, { rating: 4 }), shop('far', 1200, { rating: 4.4 })], atHome, 'any')), ['near', 'far']);
});

test('few reviews or a long way rule a place out, and only three are offered', () => {
  assert.deepEqual(names(rank([
    shop('new', 100, { rating: 5, reviews: 19 }), shop('away', 3100, { rating: 5 }),
    shop('a', 100), shop('b', 200, { reviews: 20 }), shop('c', 300), shop('d', 400),
  ], atHome, 'any')), ['a', 'b', 'c']);
});

test('near the supermarket of the trip is as good as near home, and a place found twice shows once', () => {
  const byTrip = shop('byTrip', 10_100);
  const found = rank([shop('byHome', 300), byTrip, byTrip], { home, trip }, 'any');
  assert.ok(found.kind === 'places');
  assert.deepEqual(found.places.map(({ name, from, meters }) => [name, from, Math.round(meters)]), [['byTrip', 'trip', 100], ['byHome', 'home', 300]]);
  assert.deepEqual(names(rank([shop('byHome', 300), byTrip], { home: null, trip }, 'any')), ['byTrip']);
});

test('a place nobody knows about is not shown when kosher was asked for', () => {
  const all = [
    shop('unknown', 100, { kosher: null }), shop('no', 200, { kosher: 'no' }), shop('kosher', 300), shop('mehadrin', 400, { kosher: 'mehadrin' }),
  ];
  assert.deepEqual(names(rank(all, atHome, 'any')), ['unknown', 'no', 'kosher']);
  assert.deepEqual(names(rank(all, atHome, 'kosher')), ['kosher', 'mehadrin']);
  assert.deepEqual(names(rank(all, atHome, 'mehadrin')), ['mehadrin']);
  const said = (wanted: 'any' | 'kosher', places: Place[]) => {
    const found = rank(places, atHome, wanted);
    return found.kind === 'places' && found.unknownKosher;
  };
  assert.equal(said('kosher', all), true);
  assert.equal(said('any', all), false);
  assert.equal(said('kosher', all.slice(1)), false);
  assert.equal(said('kosher', [shop('unknown', 9000, { kosher: null })]), false);
});

test('every category but "other" has a kind of shop', () => {
  assert.deepEqual(CATEGORIES.filter(({ key }) => !shopFor(key)).map(({ key }) => key), ['other']);
});

function counted(source: Partial<PlaceSource>) {
  const calls: string[] = [];
  const finder = openFinder({
    credit: '',
    locate: async (area) => { calls.push(area); return area === 'home' ? home : null; },
    search: async (category) => { calls.push(category); return [shop('unknown', 100, { kosher: null })]; },
    ...source,
  });
  return { calls, finder };
}

test('kosher applies to food alone', async () => {
  const { finder } = counted({});
  assert.deepEqual(names(await finder.suggest('meat', { area: 'home', kosher: 'kosher' })), []);
  assert.deepEqual(names(await finder.suggest('pets', { area: 'home', kosher: 'mehadrin' })), ['unknown']);
});

test('without a known area only the trip is left, and without both it says what is missing', async () => {
  const { finder, calls } = counted({});
  assert.deepEqual(await finder.suggest('meat', { area: '', kosher: 'any' }), { kind: 'noArea' });
  assert.deepEqual(await finder.suggest('meat', { area: 'nowhere', kosher: 'any' }), { kind: 'unknownArea' });
  assert.deepEqual(calls, ['nowhere']);
  assert.deepEqual(names(await counted({ trip: home }).finder.suggest('meat', { area: '', kosher: 'any' })), ['unknown']);
});

test('the same question is asked once, unless it failed', async () => {
  const { finder, calls } = counted({});
  await finder.suggest('meat', { area: 'home', kosher: 'any' });
  await finder.suggest('meat', { area: 'home', kosher: 'kosher' });
  assert.deepEqual(calls, ['home', 'meat']);

  let fails = true;
  const flaky = counted({ search: async () => { if (fails) throw new Error('offline'); return [shop('a', 100)]; } }).finder;
  await assert.rejects(flaky.suggest('meat', { area: 'home', kosher: 'any' }));
  fails = false;
  assert.deepEqual(names(await flaky.suggest('meat', { area: 'home', kosher: 'any' })), ['a']);
});

test('what a place says about itself', () => {
  const place = { ...shop('a', 0), from: 'home' as const };
  assert.equal(placeText({ ...place, meters: 720 }), '4.5 (100 ביקורות) · כ־700 מ׳ מהבית · כשר');
  assert.equal(placeText({ ...place, meters: 10, kosher: null }), '4.5 (100 ביקורות) · כ־100 מ׳ מהבית');
  assert.equal(placeText({ ...place, meters: 1240, from: 'trip', kosher: 'mehadrin' }), '4.5 (100 ביקורות) · כ־1.2 ק״מ מהסופר · כשר למהדרין');
});

test('the samples answer for every kind of shop, whatever the kosher setting', async () => {
  const finder = openFinder(samplePlaces);
  for (const { key } of CATEGORIES.filter(({ key }) => shopFor(key))) {
    for (const kosher of ['any', 'kosher', 'mehadrin'] as const) {
      const found = names(await finder.suggest(key, { area: 'בית הכרם, ירושלים', kosher }));
      assert.equal(found.length, 3, `${key} ${kosher}`);
    }
  }
});
