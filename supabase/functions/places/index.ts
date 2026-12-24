// Asks Google Places for the app, so that the key stays here. Only for people who belong to a household. One file with
// nothing to install, so that it can also be deployed by pasting it into Supabase's dashboard. Nothing is stored:
// Google doesn't allow it.
declare const Deno: { env: { get: (name: string) => string | undefined } };

type Point = { lat: number; lng: number };
type Env = { key: string | undefined; supabase: string; fetch: typeof fetch };
type Found = {
  id: string;
  displayName?: { text: string };
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
};

const SEARCH = 'https://places.googleapis.com/v1/places:searchText';
const RADIUS = 3000;
const TIMEOUT_MS = 8000;

const say = (status: number, body: unknown) => Response.json(body, { status });
const between = (value: unknown, most: number) => typeof value === 'number' && Math.abs(value) <= most;

/** Row level security shows only a member's own households, so an empty answer is a stranger. */
async function isMember(request: Request, { supabase, fetch }: Env): Promise<boolean> {
  const response = await fetch(`${supabase}/rest/v1/household_members?select=household_id&limit=1`, {
    headers: { apikey: request.headers.get('apikey') ?? '', authorization: request.headers.get('authorization') ?? '' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) return false;
  return ((await response.json()) as unknown[]).length > 0;
}

async function search({ key, fetch }: Env, fields: string[], body: object): Promise<Found[]> {
  const response = await fetch(SEARCH, {
    method: 'POST',
    headers: {
      'content-type': 'application/json', 'x-goog-api-key': key!, 'x-goog-fieldmask': fields.map((field) => `places.${field}`).join(','),
    },
    body: JSON.stringify({ languageCode: 'he', regionCode: 'IL', ...body }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Google ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return ((await response.json()) as { places?: Found[] }).places ?? [];
}

/**
 * GET says whether there is a key. POST { text } finds where a neighbourhood, a city or a branch is, and
 * POST { text, around } finds the shops that `text` describes near a point.
 */
export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method === 'GET') return say(200, { ready: Boolean(env.key) });
  if (request.method !== 'POST') return say(405, { error: 'method' });
  if (!env.key) return say(503, { error: 'no_key' });

  const { text, around } = ((await request.json().catch(() => null)) ?? {}) as { text?: unknown; around?: Partial<Point> };
  if (typeof text !== 'string' || !text.trim() || text.length > 200) return say(400, { error: 'text' });
  if (around !== undefined && !(between(around?.lat, 90) && between(around?.lng, 180))) return say(400, { error: 'around' });

  try {
    if (!(await isMember(request, env))) return say(403, { error: 'not_a_member' });
    if (!around) {
      const [place] = await search(env, ['location'], { textQuery: text, pageSize: 1 });
      return say(200, { at: place?.location ? { lat: place.location.latitude, lng: place.location.longitude } : null });
    }
    const found = await search(env, ['id', 'displayName', 'location', 'rating', 'userRatingCount', 'businessStatus'], {
      textQuery: text,
      locationBias: { circle: { center: { latitude: around.lat, longitude: around.lng }, radius: RADIUS } },
    });
    return say(200, {
      // A place that nobody rated has no rating at all.
      places: found.flatMap(({ id, displayName, location, rating, userRatingCount, businessStatus }) => (
        displayName && location && rating && userRatingCount && (businessStatus ?? 'OPERATIONAL') === 'OPERATIONAL'
          ? [{ id, name: displayName.text, at: { lat: location.latitude, lng: location.longitude }, rating, reviews: userRatingCount }]
          : [])),
    });
  } catch (error) {
    console.error(error);
    return say(502, { error: 'search_failed' });
  }
}

export default {
  fetch: (request: Request) => handle(request, {
    key: Deno.env.get('GOOGLE_PLACES_KEY'), supabase: Deno.env.get('SUPABASE_URL')!, fetch,
  }),
};
