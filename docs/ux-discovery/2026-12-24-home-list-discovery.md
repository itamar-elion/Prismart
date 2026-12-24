# UX discovery: the home list

An improvement to something that exists. The shopping and budget screens are planned separately.

**Evidence.** *Said*: the owner described it. *Seen*: found by walking the app in a browser at 390×844 and 320×568, with 18
items and invented prices. *Assumed*: nobody has confirmed it. No household has used the app for a full week yet, and
the owner is the only person who was asked, so this is a starting point and not research.

## Problem

Writing the list should take seconds, on every visit, for two people. The home screen asked its own questions first and
made people type again what they buy every week.

## Who

| | The planner (primary) | The contributor |
|---|---|---|
| Does | A big shopping every two or three weeks, looks for the cheapest place (*said*) | Adds what is missing from elsewhere (*said*) |
| Wants | One list that knows the household's shops and products | To add and leave |
| Is put off by | Settings, a long setup, a wrong price at the till (*said*) | Questions about products while adding one thing (*assumed*) |

## Jobs

1. When something runs out, I want to write it down before I forget, so I can stop thinking about it.
2. When I plan the big shopping, I want last time's products at hand, so I don't write the list from nothing.
3. When someone else does the shopping, I want them to know which product I meant, so they bring the right one.
4. When I have a minute, I want to settle which products we buy, so "where to shop" can be trusted.

## Journey: from "we're out of milk" to a ready list

| Moment | Before | Now | Priority |
|---|---|---|---|
| Opens the app | A product question fills the top. One item is in sight on a small phone (*seen*) | The question is one line. Three items are in sight | High |
| Adds a usual thing | Types the whole name every time (*seen*) | Taps it after a letter or two, or before typing | High |
| Adds several | "חלב, ביצים, לחם" became one item (*seen*) | Each becomes an item, with its own quantity and category | High |
| Settles products | "לא עכשיו" meant never again (*seen*) | "אחר כך" closes the question. "לא לשאול על זה" ends it | Medium |
| Checks which milk | Hidden until the row is opened (*seen*) | Written under the name | High |
| Changes an amount or deletes | Past categories and shops that are rarely changed (*seen*) | Category and shop are one line until asked for | Medium |

**Make or break:** the first list, and the first time the wrong product comes home.
**Keep:** undo after every tick, the guessed category, the shop question on the first item of a kind, working offline.

## Principles

1. The list comes first. What the app wants to know waits in one line.
2. What was bought once is never typed in full again.
3. A label says what the tap really does, above all when it lasts.
4. What is rarely changed is one tap further away.

## How we will know

All of it can be counted from the household's own items. Nothing new is recorded.

| Question | Sign that it works | If not |
|---|---|---|
| Is it their only list? | A week without another list (the goal in `docs/TASKS.md`) | Ask what they wrote elsewhere, and why |
| Do products get settled? | Half of the supermarket items have a product after two shoppings (*assumed target*) | Open the question by itself again when the list is short |
| Are the offers right? | They mostly tap instead of typing. Ask them after two shoppings | Change the order: recent before frequent |

## Assumptions and risks

- A closed question may be ignored, and then "where to shop" leaves items out. That screen already names them and lets
  people choose there. This is the main thing to watch.
- Offers need two purchases of a product, or one when its name is typed. A new household sees none.
- The second line makes rows taller. On a long list that costs about one item in eight on the screen.
- Tried in a browser only. The keyboard and the offers under it still need an iPhone.

## Left for later

- Headings per category, and a way into the shopping that stays in sight: the shopping screen.
- The settings: they are being changed elsewhere now. The 14 categories there could start folded.
