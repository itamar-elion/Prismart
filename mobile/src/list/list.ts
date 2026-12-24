// The list as a phone holds it: what the server last said, and the changes it has not confirmed yet. Everything here is
// pure, so that working offline can be tested without a phone.

import { findMatch, itemKey, keyFor } from '@prismart/match';
import type { Choice, Match } from '@prismart/match';
import type { CategoryKey } from './categories.ts';

export type Fields = {
  name: string;
  quantity: number;
  category: CategoryKey | (string & {});
  bought: number | null; // when, in milliseconds
  deleted: boolean;
};

export type Item = Omit<Fields, 'deleted'> & {
  id: string;
  created: number;
  clock: Partial<Record<keyof Fields, number>>; // when each field was last changed
};

/** Where a category is bought. `place: null` is the supermarket; a missing rule means nobody was asked yet. */
export type PlaceRule = { category: string; place: string | null; at: number };

export type Change =
  | { kind: 'item'; id: string; at: number; fields: Partial<Fields> }
  | { kind: 'place'; category: string; place: string | null; at: number }
  | { kind: 'match'; name: string; choice: Choice | null; at: number };

/** What sync_list returns. */
export type Snapshot = {
  items: Item[];
  places: PlaceRule[];
  /** Which product a name means in this household. */
  matches: Match[];
};

export type ListState = Snapshot & { queue: Change[] };

export const EMPTY: ListState = { items: [], places: [], matches: [], queue: [] };
export const MAX_SENT = 200;

/** Unticking something bought longer ago than this means it is needed again, not that it was ticked by mistake. */
const MISTAKE_MS = 6 * 60 * 60 * 1000;

/** The list to show: the server's, with the unconfirmed changes on top by the same rule the server applies. */
export function view(state: ListState): Snapshot {
  const items = new Map(state.items.map((item) => [item.id, item]));
  const places = new Map(state.places.map((rule) => [rule.category, rule]));
  const matches = new Map(state.matches.map((match) => [match.name, match]));
  for (const change of state.queue) {
    if (change.kind === 'place') {
      const { category, place, at } = change;
      if (at >= (places.get(category)?.at ?? 0)) places.set(category, { category, place, at });
      continue;
    }
    if (change.kind === 'match') {
      const { name, choice, at } = change;
      if (at >= (matches.get(name)?.at ?? 0)) matches.set(name, { name, choice, at });
      continue;
    }
    const { id, at, fields } = change;
    const known = items.get(id);
    if (!known && !fields.name) continue; // someone else deleted it
    const item: Item = known
      ? { ...known, clock: { ...known.clock } }
      : { id, name: '', quantity: 1, category: 'other', bought: null, created: at, clock: {} };
    let deleted = false;
    for (const key of Object.keys(fields) as (keyof Fields)[]) {
      if (at < (item.clock[key] ?? 0)) continue;
      item.clock[key] = at;
      if (key === 'deleted') deleted = fields.deleted === true;
      else Object.assign(item, { [key]: fields[key] });
    }
    if (deleted) items.delete(id);
    else items.set(id, item);
  }
  return { items: [...items.values()], places: [...places.values()], matches: [...matches.values()] };
}

/** Later than anything known about the item, even when this phone's clock runs behind the others. */
function after(now: number, item: Item): number {
  return Math.max(now, ...Object.values(item.clock).map((at) => at + 1));
}

function push(state: ListState, ...changes: Change[]): ListState {
  return changes.length ? { ...state, queue: [...state.queue, ...changes] } : state;
}

export function addItem(
  state: ListState, id: string, now: number, item: Pick<Item, 'name' | 'quantity' | 'category'>,
): ListState {
  const name = item.name.trim().replace(/\s+/g, ' ').slice(0, 200);
  if (!name) return state;
  return push(state, { kind: 'item', id, at: now, fields: { ...item, name, bought: null, deleted: false } });
}

export function editItem(
  state: ListState, item: Item, now: number, fields: Partial<Pick<Fields, 'name' | 'quantity' | 'category'>>,
): ListState {
  if (fields.name !== undefined && !fields.name.trim()) return state;
  return push(state, { kind: 'item', id: item.id, at: after(now, item), fields });
}

export function removeItems(state: ListState, items: Item[], now: number): ListState {
  return push(state, ...items.map(
    (item): Change => ({ kind: 'item', id: item.id, at: after(now, item), fields: { deleted: true } }),
  ));
}

/** Undoes a deletion. All the fields are sent, because the server's list no longer holds the item. */
export function restoreItems(state: ListState, items: Item[], now: number): ListState {
  return push(state, ...items.map(({ id, clock, created, ...fields }): Change => ({
    kind: 'item', id, at: Math.max(now, ...Object.values(clock).map((at) => at + 2)), fields: { ...fields, deleted: false },
  })));
}

export function buy(state: ListState, item: Item, now: number): ListState {
  return push(state, { kind: 'item', id: item.id, at: after(now, item), fields: { bought: now } });
}

/** Back to the list: undoes a mistaken tick, or, after a while, adds the item anew so the purchase stays recorded. */
export function unbuy(state: ListState, item: Item, now: number, newId: string): ListState {
  if (item.bought !== null && now - item.bought > MISTAKE_MS) {
    return addItem(removeItems(state, [item], now), newId, now, {
      name: item.name, quantity: item.quantity, category: item.category,
    });
  }
  return push(state, { kind: 'item', id: item.id, at: after(now, item), fields: { bought: null } });
}

export function setPlace(state: ListState, category: string, place: string | null, now: number): ListState {
  const known = view(state).places.find((rule) => rule.category === category);
  const at = Math.max(now, (known?.at ?? 0) + 1);
  return push(state, { kind: 'place', category, place: place?.trim().slice(0, 60) || null, at });
}

/** Keeps which product a name means. `null` is "not now": nobody is asked about it again. */
export function setMatch(state: ListState, name: string, choice: Choice | null, now: number): ListState {
  const { matches } = view(state);
  const key = choice ? keyFor(name, choice.byWeight) : findMatch(matches, name)?.name ?? itemKey(name);
  if (!key) return state;
  const known = matches.find((match) => match.name === key);
  return push(state, { kind: 'match', name: key, choice, at: Math.max(now, (known?.at ?? 0) + 1) });
}

/** The next changes to send. They stay in the queue until `confirm`, so a lost answer only means sending them again. */
export function toSend(state: ListState): Change[] {
  return state.queue.slice(0, MAX_SENT);
}

/** The server applied the first `sent` changes and answered with its list. Changes made meanwhile stay queued. */
export function confirm(state: ListState, sent: number, snapshot: Snapshot): ListState {
  // A database without the latest migration sends no matches.
  return { items: snapshot.items, places: snapshot.places, matches: snapshot.matches ?? [], queue: state.queue.slice(sent) };
}

/** For a list with no server: the changes become the list itself instead of waiting to be sent. */
export function keepHere(state: ListState): ListState {
  return state.queue.length ? confirm(state, state.queue.length, view(state)) : state;
}

/** Turns a list that was kept on this phone into changes for a household that was just opened. */
export function carryOver(local: ListState): ListState {
  const { items, places, matches } = view(local);
  return {
    ...EMPTY,
    queue: [
      ...restoreItems(EMPTY, items, 0).queue,
      ...places.map((rule): Change => ({ kind: 'place', ...rule })),
      ...matches.map((match): Change => ({ kind: 'match', ...match })),
    ],
  };
}

/** Reads what was saved on the phone. Damaged storage gives an empty list, which the server then fills. */
export function restore(saved: string | null): ListState {
  try {
    // A list saved by an earlier version has no matches.
    const { items, places, matches = [], queue } = JSON.parse(saved ?? '') as ListState;
    if ([items, places, matches, queue].every(Array.isArray)) return { items, places, matches, queue };
  } catch {
    // fall through
  }
  return EMPTY;
}
