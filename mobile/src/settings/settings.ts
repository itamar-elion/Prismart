// What a household set for itself. Like the list, it is what the server last said, and the changes it has not confirmed
// yet. Every choice is kept by itself with its time, so two phones that change different things don't undo each other.
import type { Benefit, Household } from '@prismart/basket';

export type Kosher = 'any' | 'kosher' | 'mehadrin';

/** A discount the household has at one chain. `cap` is the most it gives in a month, in shekels. */
export type OwnBenefit = Pick<Benefit, 'id' | 'chain' | 'off' | 'shownOn'> & { cap: number | null };

/** Each choice and what it holds. The migration's checked_setting accepts the same. */
export type Values = {
  /** For every place with food that the app suggests. */
  kosher: Kosher;
  secondStop: boolean;
  /** The least saving worth a second stop, in shekels. */
  leastSaving: number;
  /** A neighbourhood or a city, as typed. Empty: not said. */
  area: string;
};

export type Settings = Values & { benefits: OwnBenefit[] };

/** `value: null` is a benefit that was removed. */
export type Choice = { key: string; value: unknown; at: number };
export type SettingsState = { saved: Choice[]; queue: Choice[] };

export const DEFAULTS: Values = { kosher: 'any', secondStop: true, leastSaving: 20, area: '' };
export const NOTHING_SET: SettingsState = { saved: [], queue: [] };
export const MAX_AMOUNT = 10_000;
const MAX_SENT = 200;
const BENEFIT = 'benefit:';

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
};

function toBenefit({ key, value }: Choice): OwnBenefit[] {
  if (!key.startsWith(BENEFIT) || typeof value !== 'object' || value === null) return [];
  const { chain, off, cap, shownOn } = value as Partial<OwnBenefit> & { off?: { percent?: unknown; amount?: unknown } };
  const known = upTo(100, off?.percent) || upTo(MAX_AMOUNT, off?.amount);
  if (!chain || !off || !known || (shownOn !== 'receipt' && shownOn !== 'card')) return [];
  return [{ id: key.slice(BENEFIT.length), chain, off, cap: cap ?? null, shownOn }];
}

/** The settings to show and to use. A choice that a newer version of the app made and this one can't read is left out. */
export function settingsOf(state: SettingsState): Settings {
  const all = latest(state);
  const read = <K extends keyof Values>(key: K): Values[K] => {
    const value = all.get(key)?.value;
    return VALID[key](value) ? (value as Values[K]) : DEFAULTS[key];
  };
  return {
    kosher: read('kosher'), secondStop: read('secondStop'), leastSaving: read('leastSaving'), area: read('area'),
    benefits: [...all.values()].flatMap(toBenefit).sort((a, b) => a.chain.localeCompare(b.chain) || a.id.localeCompare(b.id)),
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

/** What packages/basket needs. What a monthly cap already gave is not known yet, so the whole of it counts as left. */
export function forBasket({ benefits, secondStop, leastSaving }: Settings): { household: Household; threshold: number } {
  return {
    household: {
      clubs: [],
      benefits: benefits.map(({ cap, ...benefit }) => (
        cap === null ? benefit : { ...benefit, monthlyCap: { amount: cap, used: 0 } })),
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
