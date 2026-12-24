import type { Match } from '@prismart/match';
import { useEffect, useMemo } from 'react';
import type { Settings } from '../settings/settings.ts';
import { wantedFor } from '../shop/prices.ts';
import { usePrices } from '../shop/useAnswer.ts';
import type { Ask } from '../shop/useAnswer.ts';
import { estimateAt, linesHere } from './estimate.ts';
import { setEstimate } from './trips.ts';
import type { AnyTrip, Estimate, TripShop } from './trips.ts';
import type { TripsStore } from './useTrips.ts';

type Named = { id: string; name: string; quantity: number };

/**
 * Prices any of `items` at the shop: call it with those to add up. It gives null while there are no prices, or when they
 * are not known for this shop.
 */
export function usePricing(ask: Ask | null, shop: TripShop, items: Named[], matches: Match[], settings: Settings): (some: Named[]) => Estimate | null {
  const wanted = JSON.stringify(wantedFor(linesHere(items, matches).lines));
  const { prices } = usePrices(shop.id === null ? null : ask, wanted);
  const known = prices?.wanted === wanted ? prices.prices : null;
  return useMemo(() => (some) => (known ? estimateAt(shop.id, some, matches, known, settings) : null), [known, shop.id, matches, settings]);
}

/** Writes what the trip should have cost into it. Writing the same again changes nothing, so this ends by itself. */
export function useEstimate(ask: Ask | null, trip: AnyTrip, matches: Match[], settings: Settings, change: TripsStore['change']) {
  const price = usePricing(ask, trip.shop, trip.lines, matches, settings);
  useEffect(() => {
    const estimate = price(trip.lines);
    if (estimate) change((now) => setEstimate(now, trip.id, estimate, Date.now()));
  }, [price, trip, change]);
}
