// Trips to a shop: the one that is going on, and those that ended. Like the list, a phone holds what the server last said
// and the changes it has not confirmed yet. Every field, and every line, keeps the time it was changed, so two people can
// tick in the same shop. All the prices here are in agorot, and null always means "not known", never zero.
import type { Agorot } from '@prismart/basket';

/** Where an amount comes from. 'receipt' is what was really paid: a receipt says so, or a person typed it. */
export type From = 'estimate' | 'receipt';

export type TripShop = {
  /** '<chain>:<store id>', for a branch whose prices are known. */
  id: string | null;
  chain: string | null;
  name: string;
};

/** What a line was expected to cost when it was priced from the chain's files. */
export type Expected = {
  product: string;
  byWeight: boolean;
  /** Units, or grams when by weight. */
  amount: number;
  /** The price in the file for one unit, or for a kilogram. */
  unit: Agorot;
  regular: Agorot;
  /** After promotions. */
  price: Agorot;
  promo: { id: string; text: string } | null;
};

/**
 * Why what was paid is not what was expected. 'ask' and 'other' wait for an answer: 'other' when the receipt shows another
 * product than the one on the list. 'product': another product was bought. 'promo': the promotion was not given.
 * 'price': the price in the file is wrong.
 */
export type Gap = 'ask' | 'other' | 'product' | 'promo' | 'price';

export type TripLine = {
  /** The item's id, or a new one for something that was only on the receipt. */
  id: string;
  name: string;
  quantity: number;
  category: string;
  tickedAt: number;
  /** The product's code at the chain, which for most products is the barcode. */
  code: string | null;
  /** For the whole line. */
  price: Agorot | null;
  priceFrom: From;
  expected: Expected | null;
  /** The name on the receipt, once it was read. */
  printed: string | null;
  gap: Gap | null;
};

export type Trip = {
  id: string;
  shop: TripShop;
  startedAt: number;
  finishedAt: number;
  /** An estimate covers only the lines that have a price. What was read or typed from a receipt covers everything. */
  total: Agorot | null;
  totalFrom: From;
  /** In the order they were ticked. */
  lines: TripLine[];
};

/** A trip that may still be going on. */
export type AnyTrip = Omit<Trip, 'finishedAt'> & { finishedAt: number | null };

type Total = { amount: Agorot; from: From };
type Fields = { shop: TripShop; startedAt: number; finishedAt: number | null; total: Total | null; deleted: boolean };
type LineValue = Omit<TripLine, 'id'>;

/** A trip as it is stored. A line that was taken back stays as null, so that a late change can't bring it back. */
export type Kept = Omit<Fields, 'deleted'> & {
  id: string;
  clock: Partial<Record<keyof Fields, number>>;
  lines: Record<string, { at: number; line: LineValue | null }>;
};

export type Change =
  /** Always the first one sent: only trips that changed after this version are sent back. */
  | { kind: 'since'; version: number }
  | { kind: 'trip'; id: string; at: number; fields: Partial<Fields> }
  | { kind: 'line'; trip: string; id: string; at: number; line: LineValue | null };

/** What sync_trips returns. */
export type Answer = { version: number; trips: (Kept & { deleted: boolean })[] };

export type TripsState = { trips: Kept[]; version: number; queue: Change[] };

export const NO_TRIPS: TripsState = { trips: [], version: 0, queue: [] };
const MAX_SENT = 200;
const DAY = 24 * 60 * 60 * 1000;
/** Long enough to compare a month with the same month a year ago. */
const KEPT_MS = 400 * DAY;
/** After this only what was bought and what it cost is kept on the phone. */
const DETAILS_MS = 45 * DAY;
/** Nobody shops for so long: the trip was simply never finished. */
export const FORGOTTEN_MS = 6 * 60 * 60 * 1000;

function applied({ trips, queue }: TripsState): Kept[] {
  if (!queue.length) return trips;
  const all = new Map(trips.map((trip) => [trip.id, trip]));
  const deleted = new Set<string>();
  for (const change of queue) {
    if (change.kind === 'since') continue;
    if (change.kind === 'line') {
      const trip = all.get(change.trip);
      if (!trip || change.at < (trip.lines[change.id]?.at ?? 0)) continue;
      all.set(trip.id, { ...trip, lines: { ...trip.lines, [change.id]: { at: change.at, line: change.line } } });
      continue;
    }
    const { id, at, fields } = change;
    const known = all.get(id);
    if (!known && !(fields.shop && fields.startedAt)) continue; // someone else deleted it
    const trip: Kept = known
      ? { ...known, clock: { ...known.clock } }
      : { id, shop: fields.shop!, startedAt: fields.startedAt!, finishedAt: null, total: null, clock: {}, lines: {} };
    for (const key of Object.keys(fields) as (keyof Fields)[]) {
      if (at < (trip.clock[key] ?? 0)) continue;
      trip.clock[key] = at;
      if (key !== 'deleted') Object.assign(trip, { [key]: fields[key] });
      else if (fields.deleted) deleted.add(id);
      else deleted.delete(id);
    }
    all.set(id, trip);
  }
  return [...all.values()].filter(({ id }) => !deleted.has(id));
}

function toTrip({ id, shop, startedAt, finishedAt, total, lines }: Kept): AnyTrip {
  return {
    id, shop, startedAt, finishedAt, total: total?.amount ?? null, totalFrom: total?.from ?? 'estimate',
    lines: Object.entries(lines).flatMap(([key, { line }]) => (line ? [{ id: key, ...line }] : []))
      .sort((a, b) => a.tickedAt - b.tickedAt),
  };
}

const ended = (trip: AnyTrip): trip is Trip => trip.finishedAt !== null;

/** The trips that ended, the latest first. */
export function finishedTrips(state: TripsState): Trip[] {
  return applied(state).map(toTrip).filter(ended).sort((a, b) => b.finishedAt - a.finishedAt);
}

/** The trip that is going on. A household has one at a time; if two were started without reception, the later one. */
export function openTrip(state: TripsState): AnyTrip | null {
  const [latest] = applied(state).filter(({ finishedAt }) => finishedAt === null).sort((a, b) => b.startedAt - a.startedAt);
  return latest ? toTrip(latest) : null;
}

export function tripById(state: TripsState, id: string): AnyTrip | null {
  const found = applied(state).find((trip) => trip.id === id);
  return found ? toTrip(found) : null;
}

const push = (state: TripsState, ...changes: Change[]): TripsState =>
  (changes.length ? { ...state, queue: [...state.queue, ...changes] } : state);

/** Later than anything known about the field, even when this phone's clock runs behind the others. */
function setFields(state: TripsState, id: string, fields: Partial<Fields>, now: number): TripsState {
  const clock = applied(state).find((trip) => trip.id === id)?.clock ?? {};
  const at = Math.max(now, ...(Object.keys(fields) as (keyof Fields)[]).map((key) => (clock[key] ?? 0) + 1));
  return push(state, { kind: 'trip', id, at, fields });
}

export function putLine(state: TripsState, trip: string, { id, ...line }: TripLine, now: number): TripsState {
  return setLine(state, trip, id, line, now);
}

function setLine(state: TripsState, trip: string, id: string, line: LineValue | null, now: number): TripsState {
  const known = applied(state).find((one) => one.id === trip)?.lines[id]?.at ?? 0;
  return push(state, { kind: 'line', trip, id, at: Math.max(now, known + 1), line });
}

export const removeLine = (state: TripsState, trip: string, id: string, now: number) => setLine(state, trip, id, null, now);

/** Starts shopping at a shop. A trip that is already going on moves there instead, with what was ticked in it. */
export function goTo(state: TripsState, id: string, shop: TripShop, now: number): TripsState {
  const name = shop.name.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!name) return state;
  const open = openTrip(state);
  return open
    ? setFields(state, open.id, { shop: { ...shop, name } }, now)
    : setFields(state, id, { shop: { ...shop, name }, startedAt: now, finishedAt: null }, now);
}

export const finishTrip = (state: TripsState, id: string, at: number, now = at) => setFields(state, id, { finishedAt: at }, now);
export const reopenTrip = (state: TripsState, id: string, now: number) => setFields(state, id, { finishedAt: null }, now);
export const deleteTrip = (state: TripsState, id: string, now: number) => setFields(state, id, { deleted: true }, now);

/** A trip that never was a list, such as cash at the market: only where, when and how much. */
export function addPaidTrip(state: TripsState, id: string, shop: TripShop, finishedAt: number, amount: Agorot, now: number): TripsState {
  const name = shop.name.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!name) return state;
  return setFields(state, id, {
    shop: { ...shop, name }, startedAt: finishedAt, finishedAt, total: { amount, from: 'receipt' },
  }, now);
}

/** Written down afterwards, by hand or from a receipt: there was no list to go back to. */
export const isRecorded = ({ startedAt, finishedAt }: Pick<AnyTrip, 'startedAt' | 'finishedAt'>) => startedAt === finishedAt;

/** The id of something that was only on the receipt, so that reading it again replaces it. */
export const extraId = (trip: string, i: number) => `${trip.slice(0, 24)}${String(i).padStart(12, '0')}`;
export const isExtra = ({ id }: Pick<AnyTrip, 'id'>, line: string) => line.startsWith(id.slice(0, 24));

/** What the person says they paid, or what the receipt says. */
export const setPaidTotal = (state: TripsState, id: string, amount: Agorot, now: number) =>
  setFields(state, id, { total: { amount, from: 'receipt' } }, now);

export type Estimate = {
  /** What the till should ask for. */
  total: Agorot;
  lines: Map<string, Expected & { code: string }>;
};

/** Writes the estimate on the lines. What came from a receipt is known better, so it stays. The same estimate changes nothing. */
export function setEstimate(state: TripsState, id: string, estimate: Estimate, now: number): TripsState {
  const trip = tripById(state, id);
  if (!trip) return state;
  let next = state;
  for (const line of trip.lines) {
    if (line.priceFrom === 'receipt') continue;
    const { code, ...expected } = estimate.lines.get(line.id) ?? { code: null };
    const priced = code === null ? null : (expected as Expected);
    if (line.code === code && JSON.stringify(line.expected && inOrder(line.expected)) === JSON.stringify(priced && inOrder(priced))) continue;
    next = putLine(next, id, { ...line, code, price: priced?.price ?? null, expected: priced }, now);
  }
  if (trip.totalFrom === 'receipt') return next;
  const total = estimate.lines.size ? estimate.total : null;
  return trip.total === total ? next : setFields(next, id, { total: total === null ? null : { amount: total, from: 'estimate' } }, now);
}

/** After this the prices say little about the day of the trip. */
const PRICE_MS = 3 * DAY;

/** Whether an ended trip still has to be priced: it ended without reception, or something was added to it later. */
export function needsPrices({ shop, finishedAt, lines }: Trip, now: number): boolean {
  if (shop.id === null || now - finishedAt > PRICE_MS) return false;
  const open = lines.filter(({ code, priceFrom }) => code === null && priceFrom === 'estimate');
  return open.length > 0 && (open.length === lines.length || open.some(({ tickedAt }) => tickedAt > finishedAt));
}

/** The database returns the keys of an object in an order of its own. */
const inOrder = ({ product, byWeight, amount, unit, regular, price, promo }: Expected) =>
  [product, byWeight, amount, unit, regular, price, promo?.id, promo?.text];

/**
 * Ends a trip that was never finished, when its last item was ticked; one where nothing was ticked is dropped.
 * Returns the same state when there is none.
 */
export function closeForgotten(state: TripsState, now: number): TripsState {
  let next = state;
  for (const trip of applied(state).filter(({ finishedAt }) => finishedAt === null).map(toTrip)) {
    const last = trip.lines.at(-1)?.tickedAt;
    if (now - Math.max(last ?? 0, trip.startedAt) < FORGOTTEN_MS) continue;
    next = last ? finishTrip(next, trip.id, last, now) : deleteTrip(next, trip.id, now);
  }
  return next;
}

function trim(trips: Kept[], now: number): Kept[] {
  return trips.filter(({ startedAt }) => startedAt > now - KEPT_MS).map((trip) => {
    if (trip.finishedAt === null || trip.startedAt > now - DETAILS_MS) return trip;
    if (!Object.values(trip.lines).some(({ line }) => !line || line.expected)) return trip;
    const lines = Object.entries(trip.lines).flatMap(([id, { at, line }]) => (line ? [[id, { at, line: { ...line, expected: null } }]] : []));
    return { ...trip, lines: Object.fromEntries(lines) };
  });
}

/** How a store holds, sends and saves the trips. */
export const tripsModel = {
  empty: NO_TRIPS,
  toSend: ({ version, queue }: TripsState): Change[] => [{ kind: 'since', version }, ...queue.slice(0, MAX_SENT)],
  confirm(state: TripsState, sent: number, answer: Answer): TripsState {
    const trips = new Map(state.trips.map((trip) => [trip.id, trip]));
    for (const { deleted, ...trip } of answer.trips) {
      if (deleted) trips.delete(trip.id);
      else trips.set(trip.id, trip);
    }
    // The first change sent is only the version.
    return { trips: trim([...trips.values()], Date.now()), version: answer.version, queue: state.queue.slice(sent - 1) };
  },
  /** With no server, the changes become the trips themselves. */
  keepHere: (state: TripsState): TripsState =>
    (state.queue.length ? { ...state, trips: trim(applied(state), Date.now()), queue: [] } : state),
  restore(text: string | null): TripsState {
    try {
      const { trips, version, queue } = JSON.parse(text ?? '') as TripsState;
      if (Array.isArray(trips) && Array.isArray(queue)) return { trips, version: Number(version) || 0, queue };
    } catch {
      // fall through
    }
    return NO_TRIPS;
  },
};

/** Turns trips that were kept on this phone into changes for a household that was just opened. */
export function carryTrips(local: TripsState): TripsState {
  return {
    ...NO_TRIPS,
    queue: applied(local).flatMap(({ id, clock, lines, ...fields }): Change[] => [
      { kind: 'trip', id, at: Math.max(fields.startedAt, ...Object.values(clock)), fields },
      ...Object.entries(lines).map(([line, kept]): Change => ({ kind: 'line', trip: id, id: line, at: kept.at, line: kept.line })),
    ]),
  };
}
