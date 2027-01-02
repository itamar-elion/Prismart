# The first version, for one household

A shared shopping list that knows what things cost, and says where to shop.

| Part | What |
|---|---|
| `mobile` | Expo app, tried in Expo Go |
| Supabase | Sign-in, the database, and live updates between the household's phones |
| `worker` | Cloudflare Worker: a daily job that reads the chains' price files, and the API that works out where to shop |

## The first TestFlight build

Decided by the owner on 2026-12-24: one build, once all of this is in `dev`.

1. Three screens: the list as the home screen, shopping in a chosen branch (by aisle or category, last-minute items, the
   end of the trip, and a scan of the receipt), and the budget.
2. Checks, then a QA session as different kinds of customers, then a second one after reading what people like and dislike
   in similar apps.
3. The build. Then the household uses only this list for a week, and one real trip is compared with its receipt.

Built from `6d8d3d7` and sent to TestFlight on 2026-12-25, as 0.1.0 (2).

## 1. Prices

Read the price and promotion files the chains must publish by law, every morning, for the branches in Jerusalem.

- Five portals: Shufersal, publishedprices.co.il (Rami Levy, Osher Ad, Yohananof, Tiv Taam and more), Carrefour, Bina,
  Super-Pharm.
- One step per branch, so a failure repeats only that branch. Files can be missing at night, while they are replaced.
- **Done when** every chosen branch has today's prices, and a sample matches the shelf.

## 2. The shared list

- Google sign-in, and a link that invites a second person into the household.
- An item has a name, a quantity, a category guessed from the name, and a place. A category can always go to one shop.
- Add, change the quantity, mark as bought, delete. Works without reception and catches up later.
- Keep the date of every purchase: it is the base for guessing what is about to run out.
- **Done when** the household used only this list for a week.

## 3. Matching products

- The first time an item is added, offer three or four real products. The choice is kept. "Any brand" is a choice too.
- Chains are joined by barcode. Private labels have no shared barcode, so they count only under "any brand".
- **Done when** 100 products the household buys are matched, each with a price in at least two chains.
- Built in `packages/match` and shown in the list once prices are loaded; until then nothing asks. "Any brand" joins only
  products whose names say the same kind and size, so it leaves some out. No product photos.
- Checked on 2026-12-24 with about 150 common words on the real prices of one branch of each of eight chains, without Rami
  Levy and Osher Ad. What was wrong there is kept in `packages/match/tests/real-names.test.ts`. Known gaps: two chains cut
  every name at 20 letters, so a kind can be missing from it; close to half of the products name no maker; and prepared
  food sold by weight can come before the packed kind ("אפונה"). Not checked on this household's own list yet.
- Fruit and vegetables are counted as people buy them, by the piece or the box, and become kilograms only for the price
  (`packages/match/src/loose.ts` has the average weights). The unit is part of the name: "2 קילו עגבניות" is a weight and 4
  of "עגבניות" are four, so the database and earlier versions of the app need no change. A product that was last bought by
  weight is offered by weight again. The weights are estimates, and receipts don't correct them yet.

## 4. Where to shop

- Price the whole basket at each branch, with only the discounts and clubs the household has.
- Group the items that are cheaper elsewhere by branch. Suggest a second trip only above a saving the user sets, and
  never more than one extra stop.
- **Done when** the estimate for a real trip is within a few percent of the receipt.

- Built in `packages/basket` and shown in the app through the button "השוואת מחירים" (`mobile/src/shop`). The database
  function `prices_for` sends the prices of the products on the list, and the phone does the calculation. Without prices
  there is no button.
- The list shows what each basket should cost, and what all of them come to (`mobile/src/shop/baskets.ts`). A basket is what
  is bought at one place, or one category of the supermarket. The comparison asks which basket first.
- The comparison shows every branch as a basket (`mobile/src/ui/Where.tsx`, `mobile/src/shop/compare.ts`). A basket is full
  when the branch has everything that any branch sells. Full ones come first, however cheap the others are, and then those
  with the least missing. The price on the list is of that first basket.
- An offer to split appears when a second stop saves enough, or when the first shop lacks something another one has. In the
  split, a tap on a price moves the item to that shop's basket and the totals are worked out again.
- Regular shops such as a greengrocer publish no prices. Their basket is priced as in the supermarkets, by the likeliest
  product for each name, and the screen says so. In the supermarket nothing is guessed.
- The chains publish no coordinates. Those of the branches are in `mobile/src/shop/branchPoints.ts`, found by address in
  OpenStreetMap (© OpenStreetMap contributors, ODbL). A branch whose address wasn't found is left out of the map and shows
  no distance; nothing is guessed. A new branch needs a line there. Distances are in a straight line.
- The phone's location is asked for only when someone sorts by distance, stays on the phone, and is not kept.
- The map is Apple's on the iPhone. Google's needs a key, so Android and the web show the branches without streets.
- Opening hours are not shown: no source we read has them.
- A household hides the chains and branches it never goes
  to, from the answer itself.
- An accepted split is a setting of the household (`trip`): the items of the second stop. The rules of where a category is
  bought don't change, and the split is over when none of those items is left to buy.
- How many times a promotion can be used ("up to 2 per customer") is read from the chains' files and kept to; products of
  one promotion share its limit. A promotion that runs only on some days, or whose limit can't be read, is left out.
- Promotions of a club or a card count only for a household that said it has it. The ones we know are in
  `mobile/src/shop/clubs.ts`: the credit cards of Shufersal and Carrefour, Carrefour's app, and Super-Pharm's LifeStyle. All
  others are left out.
- "32 נייר טואלט" is one pack of 32, for things that people count by the piece (`packages/match/src/lines.ts`).
- Known gaps: what a monthly cap already gave is not known. Offers on products sold by weight are left out, so meat and
  produce can come out too high. Not compared with a receipt yet.

## 5. Places nearby

When a category is bought at a regular shop and the household has none yet, suggest a few, such as a butcher near home or
near the supermarket of the coming trip. Decided with the owner:

- Every kind of shop, food or not, near home and near the supermarket of the trip.
- Ordered by distance and rating, and only places with enough reviews. Parking is left out.
- Offered once, when there is no regular shop yet; what is chosen becomes the regular one. After that only on request,
  through a button for other places nearby.
- Kosher is left out for now, in the settings too: no source says which places are kosher (`docs/PLACES.md`).

The settings hold the `area`, a neighbourhood or a city (`settingsOf` in `mobile/src/settings/settings.ts`). A `kosher`
choice that was saved stays saved, but is neither shown nor used. For part 4, `forBasket` there gives the clubs, cards and least
saving.

Built in `mobile/src/nearby` and shown in `PlacePicker`. The shops come from Google Places through the function
`supabase/functions/places` (`docs/PLACES.md`), and nothing is offered until it is deployed with a key (`docs/SETUP.md`).
`EXPO_PUBLIC_SAMPLE_PLACES=1` shows invented shops instead. The supermarket of the trip counts only after a split was
accepted, because nothing else says where the household is going. Not tried on real places yet.

## 6. What is about to run out

- Guess it from the purchases, and ask in one line above the list: add, or "still have some". Nothing before a third
  purchase. `npm run simulate -w mobile` shows how good the guesses are on made-up households.
- **Done when** most of a real household's suggestions are accepted for a month.

## 7. Budget and trends

What the finished trips of a month cost, against a budget the household sets, and where it could spend less.

- An amount is from a receipt or an estimate, and the screen always says which. A trip or an item without a price is
  counted and named, never taken as zero.
- The month the first trip was recorded in is not an ordinary month, so nothing is compared with it.
- Suggestions: the regular basket at another branch, at today's prices; a product that receipts show for less elsewhere;
  a product whose price rose; a category that passed its ordinary month.
- A purchase that never was a list, such as cash at the market, is added by hand: where, when and how much. A wrong amount
  is corrected in the trip itself.
- Built in `mobile/src/budget` and `mobile/src/ui/Budget.tsx`. Tried on made-up trips only. **Done when** a month's total
  matches the household's receipts, and one suggestion was worth following.

## 8. Shopping

The list is the home screen, and the shopping has its own (`mobile/src/ui/Shopping.tsx`), next to the budget in the bar
at the bottom.

- Choose the shop, and tick by department. The order of the departments is learned from the last trips at the same shop.
- The trip ends with the button or with the last tick, and can be opened again. Something can be added at the last minute,
  also after the end, and what was paid can be typed in.
- During a trip, a tick on the list counts in it too, unless that item is bought elsewhere.
- A trip that ended before its prices arrived is priced later, for up to three days (`PriceTrips`).
- One trip at a time for a household, shared by its phones. A trip that nobody ended is closed by itself.
- A finished trip (`Trip` in `mobile/src/trips/trips.ts`) keeps what each line was expected to cost and which promotion was
  counted, so that a receipt can later be compared with it line by line. This is kept for 45 days, and the trip for 400.
- All the past purchases, by month, open from the shop picker and from the budget (`mobile/src/ui/Past.tsx`). An ordinary
  trip can still take its receipt there, however late.
- A purchase made without the app is added from its receipt (`mobile/src/ui/FromReceipt.tsx`, `mobile/src/trips/purchase.ts`).
  The names the household uses are sent with the photos, so that the receipt's products come back by those names. A person
  checks the shop, the day, the products and the total before anything is saved. What was waiting on the list that day
  leaves it, and the other products are remembered as bought, except for bags, deposits and refunds.
- **Done when** the household did four real trips with it, and the order of the departments fits its usual shop.

## 9. Receipts

After a trip its receipt can be photographed, in up to four parts. The function `supabase/functions/read-receipt` reads it
with Google's Gemini and matches it to the lines of the trip; `mobile/src/trips/receipt.ts` compares.

- A difference of up to a shekel is ignored. For a real one, the reason is taken from the receipt when it says it, and
  otherwise asked: another product, a promotion that was not given, a price that changed, or an amount that was misread.
- What was paid counts at that branch as long as the chain's file still says what it said then, for up to 30 days. A
  promotion that was not given is not counted there again. Every price in the app goes through `correct`.
- A shop that publishes no prices, such as a stock shop, is compared by what was paid there in the last 60 days
  (`mobile/src/trips/receiptShops.ts`), and the answer says since when. Only products whose barcode was printed and that
  are not sold by weight count. While something on the list has no price there, it is offered only as a second stop.
- The app doesn't store the photos. On the free plan Google may use them to improve its products.
- Neither phone system reads Hebrew by itself, and that is why it is done by a service. A person can read 15 receipts a
  day, and everybody together 60 (`count_receipt_read`). Google's free plan may allow fewer; then the app says to try tomorrow.
- **Done when** ten real receipts, from the shops of the household, were read with no more than one wrong line each. Not
  tried on a real receipt yet.

## Later

Prices from small shops, banners.
