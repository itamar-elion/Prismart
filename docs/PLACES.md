# Where shops nearby can come from

Checked on 2026-12-24. Nothing is connected yet: the app has only invented places (`mobile/src/nearby/sample.ts`). A real
source implements `PlaceSource` in `mobile/src/nearby/places.ts`.

| Source | Rating and number of reviews | Price | Kosher |
|---|---|---|---|
| [Google Places](https://developers.google.com/maps/billing-and-pricing/pricing) | Yes | 1,000 searches a month free, then $35 per 1,000. Needs a billing account | No such field or type |
| Google's [demo key](https://developers.google.com/maps/demo-key) | Not tried | Free, 100 requests a day, no billing account. For testing only, not for production | Same |
| [Foursquare](https://foursquare.com/pricing/) | Yes, as [Premium fields](https://docs.foursquare.com/fsq-developers-places/reference/response-fields) | $18.75 per 1,000, with no free Premium calls listed | Not checked |
| OpenStreetMap | No | Free, with credit | [`diet:kosher`](https://wiki.openstreetmap.org/wiki/Key:diet:kosher), where someone filled it in. No tag for mehadrin |

**Recommended: Google Places.** A suggestion takes a search near home and one near the supermarket, and only when a shop is
being chosen, so one household should stay far inside the free 1,000. Set a daily quota anyway, so that a bug can't cost
money. How well each source covers Jerusalem was not measured.

Before connecting it:

- **Kosher has no source.** With "kosher" chosen, a place whose status is unknown is hidden, so with Google alone almost
  every food shop would be. A list of certified businesses is needed. The government's open
  data has [one](https://data.gov.il/dataset/kosherbusiness), regular or mehadrin, but it covers only Yokneam Illit (63
  businesses) and none in Jerusalem. The Jerusalem Religious Council is the one to ask.
- **The key stays off the phone.** The app asks our own server, which asks Google.
- **[Google's rules](https://developers.google.com/maps/documentation/places/web-service/policies):** names, addresses and
  ratings may not be stored, only the place ID, and coordinates for 30 days. The list keeps the chosen shop's name, so
  decide first how to do that within the rules. "Google Maps" must be shown by the results (`PlaceSource.credit`).
