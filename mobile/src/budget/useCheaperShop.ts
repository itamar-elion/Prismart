import { useEffect, useState } from 'react';
import type { Settings } from '../settings/settings.ts';
import { wantedFor } from '../shop/prices.ts';
import type { Prices, Wanted } from '../shop/prices.ts';
import type { Ask } from '../shop/useAnswer.ts';
import { cheaperShop, regularBasket } from './save.ts';
import type { Advice } from './save.ts';
import type { FinishedTrip } from './trips.ts';

/** Asks once for today's prices of the regular basket. Without them the other suggestions still stand. */
export function useCheaperShop(ask: Ask | null, trips: FinishedTrip[], settings: Settings, now: number): { shop: Advice | null; failed: boolean } {
  const [found, setFound] = useState<{ wanted: string; prices: Prices } | null>(null);
  const [failed, setFailed] = useState(false);
  const basket = regularBasket(trips, now);
  const wanted = basket ? JSON.stringify(wantedFor(basket.lines)) : null;
  useEffect(() => {
    if (!ask || !wanted) return;
    let current = true;
    setFailed(false);
    ask(JSON.parse(wanted) as Wanted).then(
      (prices) => { if (current) setFound({ wanted, prices }); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [ask, wanted]);
  return { shop: basket && found?.wanted === wanted ? cheaperShop(basket, found!.prices, settings) : null, failed };
}
