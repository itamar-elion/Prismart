// What was bought, and which suggestions were turned down, as a phone holds them. Everything here is pure.

import type { Change as ListChange, Item } from '../list/list.ts';
import { DAY } from './suggest.ts';
import type { Dismissal, Purchase } from './suggest.ts';

export type Change = Dismissal | { id: string; undone: true };

export type History = {
  purchases: Purchase[];
  dismissals: Dismissal[];
  queue: Change[]; // answers the server has not confirmed yet
  readAt: number; // when all the purchases were last read from the server; 0 for never
};

export const NOTHING: History = { purchases: [], dismissals: [], queue: [], readAt: 0 };

/** Long enough for what is bought every few months. The server returns dismissals for as long. */
const KEPT = 400 * DAY;
const MOST = 2000;
/** Purchases may still arrive from a phone that was offline, or be undone, within the first; after the second, all are read. */
const UNSETTLED = 14 * DAY;
const READ_ALL = 7 * DAY;

/** Takes note of what the list shows as bought, and forgets a purchase whose tick was undone. */
export function record(history: History, items: Item[], now: number): History {
  const known = new Map(history.purchases.map((purchase) => [purchase.id, purchase]));
  let changed = false;
  for (const { id, name, quantity, category, bought } of items) {
    const old = known.get(id);
    if (bought === null) {
      changed = known.delete(id) || changed;
    } else if (bought > now - KEPT && !(old && old.at === bought && old.name === name && old.quantity === quantity && old.category === category)) {
      known.set(id, { id, name, quantity, category, at: bought });
      changed = true;
    }
  }
  return changed ? { ...history, purchases: trim([...known.values()], now) } : history;
}

function trim(purchases: Purchase[], now: number): Purchase[] {
  return purchases.filter(({ at }) => at > now - KEPT).sort((a, b) => a.at - b.at).slice(-MOST);
}

/** From when to read purchases: the last weeks usually, and everything from time to time. */
export function readFrom(history: History, now: number): number {
  const newest = history.purchases.at(-1)?.at;
  return newest === undefined || now - history.readAt > READ_ALL ? now - KEPT : Math.min(newest, now) - UNSETTLED;
}

/** Bought here, and not known to have reached the server. */
export function unsent(queue: ListChange[]): string[] {
  return queue.flatMap((change) => (change.kind === 'item' && change.fields.bought ? [change.id] : []));
}

/** The server's purchases since `from` replace what was known of that time, except for `keep`. */
export function withPurchases(history: History, read: Purchase[], from: number, keep: string[], now: number): History {
  const kept = new Set(keep);
  const known = new Map(history.purchases.filter(({ id, at }) => at < from || kept.has(id)).map((one) => [one.id, one]));
  for (const purchase of read) known.set(purchase.id, purchase);
  return { ...history, purchases: trim([...known.values()], now), readAt: from <= now - KEPT ? now : history.readAt };
}

/** The server took the first `sent` changes, and these are the household's dismissals. */
export function withDismissals(history: History, sent: number, dismissals: Dismissal[]): History {
  return { ...history, dismissals, queue: history.queue.slice(sent) };
}

export function dismiss(history: History, id: string, name: string, now: number): History {
  return { ...history, queue: [...history.queue, { id, name, at: now }] };
}

export function undismiss(history: History, id: string): History {
  return { ...history, queue: [...history.queue, { id, undone: true }] };
}

/** The dismissals that count: the server's, with the unconfirmed changes on top. */
export function dismissals(history: History): Dismissal[] {
  const all = new Map(history.dismissals.map((one) => [one.id, one]));
  for (const change of history.queue) {
    if ('undone' in change) all.delete(change.id);
    else all.set(change.id, change);
  }
  return [...all.values()];
}

/** For a phone with no server: nothing waits to be sent. */
export function keepHere(history: History, now: number): History {
  if (!history.queue.length) return history;
  return { ...history, queue: [], dismissals: dismissals(history).filter(({ at }) => at > now - KEPT) };
}

/**
 * Moves what one phone learned into a household that was just opened. The purchases go as items that were bought and
 * cleared, which is how the server records any purchase; those still on the list go with it.
 */
export function carryOver(local: History, onList: Item[]): { list: ListChange[]; history: History } {
  const there = new Set(onList.map(({ id }) => id));
  return {
    list: local.purchases.filter(({ id }) => !there.has(id)).map(({ id, at, name, quantity, category }) => ({
      kind: 'item', id, at, fields: { name, quantity, category, bought: at, deleted: true },
    })),
    history: { ...NOTHING, purchases: local.purchases, queue: dismissals(local) },
  };
}

export function restore(saved: string | null): History {
  try {
    const { purchases, dismissals: turnedDown, queue, readAt } = JSON.parse(saved ?? '') as History;
    if ([purchases, turnedDown, queue].every(Array.isArray)) {
      return { purchases, dismissals: turnedDown, queue, readAt: Number(readAt) || 0 };
    }
  } catch {
    // fall through
  }
  return NOTHING;
}
