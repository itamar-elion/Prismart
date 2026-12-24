// What a household set for itself. Like the list, it is what the server last said, and the changes it has not confirmed
// yet. Every choice is kept by itself with its time, so two phones that change different things don't undo each other.
import type { Benefit, Household } from '@prismart/basket';
import { CLUBS } from '../shop/clubs.ts';

export type Kosher = 'any' | 'kosher' | 'mehadrin';

/** A discount the household has at one chain. `cap` is the most it gives in a month, `min` the least purchase, in shekels. */
export type OwnBenefit = Pick<Benefit, 'id' | 'chain' | 'off' | 'shownOn'> & { cap: number | null; min: number | null };

/** A place the household never goes to: a whole chain by its key, or one branch by its id, '<chain>:<store id>'. */
export type Away = { id: string; name: string };

/** An accepted split of the supermarket's items into two stops. `moved` are the items bought at the second. */
export type Trip = { main: string; second: string; moved: string[] };

/** Each choice and what it holds. The migration's checked_setting accepts the same. */
export type Values = {
  /** Not shown or used for now: nothing says which places are kosher. Kept because households may have chosen it. */
  kosher: Kosher;
  secondStop: boolean;
  /** The least saving worth a second stop, in shekels. */
  leastSaving: number;
  /** A neighbourhood or a city, as typed. Empty: not said. */
  area: string;
  /** For a month, in whole shekels. 0: none was set. */
  budget: number;
};

/** `clubs` are ids in shop/clubs.ts. */
export type Settings = Values & { benefits: OwnBenefit[]; away: Away[]; clubs: string[]; trip: Trip | null };

/** `value: null` is something that was taken back: a benefit, a hidden place, a split. */
export type Choice = { key: string; value: unknown; at: number };
export type SettingsState = { saved: Choice[]; queue: Choice[] };

export const DEFAULTS: Values = { kosher: 'any', secondStop: true, leastSaving: 20, area: '', budget: 0 };
export const NOTHING_SET: SettingsState = { saved: [], queue: [] };
export const MAX_AMOUNT = 10_000;
export const MAX_BUDGET = 100_000;
const MAX_SENT = 200;
const BENEFIT = 'benefit:';
const AWAY = 'away:';
const CLUB = 'club:';
const TRIP = 'trip';

/** For whoever never allows a second stop. Not Infinity, which JSON turns into null. */
const NEVER = 1_000_000;

function latest({ saved, queue }: SettingsState): Map<string, Choice> {
  const all = new Map(saved.map((choice) => [choice.key, choice]));
  for (const choice of queue) if (choice.at >= (all.get(choice.key)?.at ?? 0)) all.set(choice.key, choice);
  return all;
}

const upTo = (max: number, value: unknown): value is number => typeof value === 'number' && value > 0 && value <= max;

const VALID: { [K in keyof Values]: (value: unknown) => boolean } = {
  kosher: (value) => value === 'any' || value === 'kosher' || value === 'mehadrin',
  secondStop: (value) => typeof value === 'boolean',
  leastSaving: (value) => upTo(MAX_AMOUNT, value),
  area: (value) => typeof value === 'string',
  budget: (value) => value === 0 || upTo(MAX_BUDGET, value),
};

function toBenefit({ key, value }: Choice): OwnBenefit[] {
  if (!key.startsWith(BENEFIT) || typeof value !== 'object' || value === null) return [];
  const { chain, off, cap, min, shownOn } = value as Partial<OwnBenefit> & { off?: { percent?: unknown; amount?: unknown } };
  const known = upTo(100, off?.percent) || upTo(MAX_AMOUNT, off?.amount);
  if (!chain || !off || !known || (shownOn !== 'receipt' && shownOn !== 'card')) return [];
  return [{ id: key.slice(BENEFIT.length), chain, off, cap: cap ?? null, min: min ?? null, shownOn }];
}

function toAway({ key, value }: Choice): Away[] {
  return key.startsWith(AWAY) && typeof value === 'string' ? [{ id: key.slice(AWAY.length), name: value }] : [];
}

function toTrip(value: unknown): Trip | null {
  const { main, second, moved } = (value ?? {}) as Partial<Trip>;
  return typeof main === 'string' && typeof second === 'string' && Array.isArray(moved) ? { main, second, moved } : null;
}

/** The settings to show and to use. A choice that a newer version of the app made and this one can't read is left out. */
export function settingsOf(state: SettingsState): Settings {
  const all = latest(state);
  const read = <K extends keyof Values>(key: K): Values[K] => {
    const value = all.get(key)?.value;
    return VALID[key](value) ? (value as Values[K]) : DEFAULTS[key];
  };
  return {
    kosher: read('kosher'), secondStop: read('secondStop'), leastSaving: read('leastSaving'), area: read('area'), budget: read('budget'),
    benefits: [...all.values()].flatMap(toBenefit).sort((a, b) => a.chain.localeCompare(b.chain) || a.id.localeCompare(b.id)),
    away: [...all.values()].flatMap(toAway).sort((a, b) => a.name.localeCompare(b.name, 'he') || a.id.localeCompare(b.id)),
    clubs: CLUBS.map(({ id }) => id).filter((id) => all.get(CLUB + id)?.value === true),
    trip: toTrip(all.get(TRIP)?.value),
  };
}

function push(state: SettingsState, key: string, value: unknown, now: number): SettingsState {
  // Later than what is known, even when this phone's clock runs behind the others.
  const at = Math.max(now, (latest(state).get(key)?.at ?? 0) + 1);
  return { ...state, queue: [...state.queue, { key, value, at }] };
}

export function choose<K extends keyof Values>(state: SettingsState, key: K, value: Values[K], now: number): SettingsState {
  const next = typeof value === 'string' ? value.trim().slice(0, 60) : value;
  return settingsOf(state)[key] === next ? state : push(state, key, next, now);
}

/** Adds a benefit, or changes the one with the same id. */
export function putBenefit(state: SettingsState, { id, ...benefit }: OwnBenefit, now: number): SettingsState {
  return push(state, BENEFIT + id, benefit, now);
}

export function removeBenefit(state: SettingsState, id: string, now: number): SettingsState {
  return push(state, BENEFIT + id, null, now);
}

/** Leaves a chain or a branch out of every answer. */
export function hidePlace(state: SettingsState, { id, name }: Away, now: number): SettingsState {
  return push(state, AWAY + id, name.trim().slice(0, 120), now);
}

export function showPlace(state: SettingsState, id: string, now: number): SettingsState {
  return push(state, AWAY + id, null, now);
}

export function isAway(away: Away[], { id, chain }: { id: string; chain: string }): boolean {
  return away.some((place) => place.id === id || place.id === chain);
}

/** Whether the household is in a club, or has a chain's card. */
export function setClub(state: SettingsState, id: string, has: boolean, now: number): SettingsState {
  return push(state, CLUB + id, has, now);
}

/** Accepts a split for the whole household, or takes it back. */
export function setTrip(state: SettingsState, trip: Trip | null, now: number): SettingsState {
  return push(state, TRIP, trip, now);
}

/** What packages/basket needs. What a monthly cap already gave is not known yet, so the whole of it counts as left. */
export function forBasket({ benefits, clubs, secondStop, leastSaving }: Settings): { household: Household; threshold: number } {
  return {
    household: {
      clubs: CLUBS.filter(({ id }) => clubs.includes(id)).map(({ id, chain }) => ({ chain, club: id })),
      benefits: benefits.map(({ cap, min, ...benefit }) => ({
        ...benefit, ...(cap !== null && { monthlyCap: { amount: cap, used: 0 } }), ...(min !== null && { minPurchase: min }),
      })),
    },
    threshold: secondStop ? leastSaving : NEVER,
  };
}

function confirm(state: SettingsState, sent: number, saved: Choice[]): SettingsState {
  return { saved, queue: state.queue.slice(sent) };
}

/** How a store holds, sends and saves the settings. */
export const settingsModel = {
  empty: NOTHING_SET,
  toSend: ({ queue }: SettingsState) => queue.slice(0, MAX_SENT),
  confirm,
  /** With no server, the changes become the settings themselves. */
  keepHere: (state: SettingsState) => (state.queue.length ? confirm(state, state.queue.length, [...latest(state).values()]) : state),
  restore(text: string | null): SettingsState {
    try {
      const { saved, queue } = JSON.parse(text ?? '') as SettingsState;
      if (Array.isArray(saved) && Array.isArray(queue)) return { saved, queue };
    } catch {
      // fall through
    }
    return NOTHING_SET;
  },
};

/** Turns settings that were kept on this phone into changes for a household that was just opened. */
export function carrySettings(local: SettingsState): SettingsState {
  return { saved: [], queue: [...latest(local).values()].filter(({ value }) => value !== null) };
}
