# Where shops nearby can come from

Checked on 2026-12-24. The owner chose Google Places. It is built but not switched on: it needs a key (`docs/SETUP.md`,
"Shops nearby"), and until the function has one the app offers nothing. Every source implements `PlaceSource` in
`mobile/src/nearby/places.ts`; the invented places are in `sample.ts` there.

| Source | Rating and number of reviews | Price | Kosher |
|---|---|---|---|
| [Google Places](https://developers.google.com/maps/billing-and-pricing/pricing) | Yes | 1,000 searches a month free, then $35 per 1,000. Needs a billing account | No such field or type |
| Google's [demo key](https://developers.google.com/maps/demo-key) | Not tried | Free, 100 requests a day, no billing account. For testing only, not for production | Same |
| [Foursquare](https://foursquare.com/pricing/) | Yes, as [Premium fields](https://docs.foursquare.com/fsq-developers-places/reference/response-fields) | $18.75 per 1,000, with no free Premium calls listed | Not checked |
| OpenStreetMap | No | Free, with credit | [`diet:kosher`](https://wiki.openstreetmap.org/wiki/Key:diet:kosher), where someone filled it in. No tag for mehadrin |

**Why Google Places:** ratings, and a free 1,000. A suggestion takes a search near home, one near the supermarket if a split
was accepted, and once for each app start a search for where each of them is. It is asked only when a shop is being chosen.
A quota of 30 searches a day should keep every month inside the free 1,000. How well each source covers Jerusalem was not measured.

How it is connected:

- **The key stays off the phone.** The app asks the Supabase function `supabase/functions/places`, which asks Google, and
  only for members of a household.
- **[Google's rules](https://developers.google.com/maps/documentation/places/web-service/policies):** names, addresses and
  ratings may not be stored, only the place ID, and coordinates for 30 days. So
  the function and the app store nothing, and whoever picks a shop gives it the household's own name ("הקצב"), which is
  what the list keeps. "Google Maps" is shown by the results (`PlaceSource.credit`).

**Kosher is left out for now**, by the owner's decision, because no source covers it. If it returns: the government's open
data has [a list of certified businesses](https://data.gov.il/dataset/kosherbusiness), regular or mehadrin, but only of
Yokneam Illit (63 businesses) and none in Jerusalem. The Jerusalem Religious Council is the one to ask.
