import type { Lines } from '@prismart/match';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Settings } from '../settings/settings.ts';
import { timeout } from '../supabase.ts';
import type { Supabase } from '../supabase.ts';
import { answerFor, basketAt, divide } from './answer.ts';
import type { Answer, Divided } from './answer.ts';
import { wantedFor } from './prices.ts';
import type { Prices, Wanted } from './prices.ts';

const TIMEOUT_MS = 20_000;
/** The calculation holds the phone for a moment, so what is on the screen has to be drawn first. */
const DRAW_MS = 50;

export type Ask = (wanted: Wanted) => Promise<Prices>;

export const askPrices = (supabase: Supabase): Ask => async (wanted) => {
  const { data, error } = await supabase.rpc('prices_for', { p_wanted: wanted }).abortSignal(timeout(TIMEOUT_MS));
  if (error) throw error;
  return data as Prices;
};

/** An answer, with the list it was worked out for and the time of its prices. */
export type Shown = {
  answer: Answer; lines: Lines; now: string;
  /** The same basket at any of the branches in `answer.options`. */
  at: (id: string) => Answer['best'];
  /** The basket divided between two of them, with these items at the second. */
  divide: (ids: { main: string; second: string }, moved: string[]) => Divided | null;
};

/** The prices of what is asked about, a `wantedFor` as text. They are fetched again when it changes or the app comes back. */
export function usePrices(ask: Ask | null, wanted: string) {
  const [prices, setPrices] = useState<{ wanted: string; prices: Prices } | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const retry = () => setTries((count) => count + 1);

  useEffect(() => {
    const active = AppState.addEventListener('change', (state) => { if (state === 'active') retry(); });
    return () => active.remove();
  }, []);

  useEffect(() => {
    if (!ask) return;
    let current = true;
    setFailed(false);
    ask(JSON.parse(wanted) as Wanted).then(
      (found) => { if (current) setPrices({ wanted, prices: found }); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [ask, wanted, tries]);

  return { prices, failed, retry };
}

/**
 * Where to shop for these lines. The prices are fetched again only when other products are asked about or the app comes
 * back; whatever else changes is worked out here. The last answer stays while the next one is on its way.
 */
export function useAnswer(ask: Ask, lines: Lines, settings: Settings) {
  const [shown, setShown] = useState<(Shown & { input: string }) | null>(null);
  const wanted = JSON.stringify(wantedFor(lines.lines));
  const { prices, failed, retry } = usePrices(ask, wanted);

  const { benefits, clubs, away, secondStop, leastSaving } = settings;
  const input = JSON.stringify([lines, benefits, clubs, away, secondStop, leastSaving]);
  useEffect(() => {
    // Prices of other products would make the new ones look as if nobody sells them.
    if (!prices || prices.wanted !== wanted) return;
    const timer = setTimeout(() => {
      setShown({
        answer: answerFor(lines, prices.prices, settings), lines, now: prices.prices.now, input,
        at: (id) => basketAt(id, lines, prices.prices, settings),
        divide: (ids, moved) => divide(ids, moved, lines, prices.prices, settings),
      });
    }, DRAW_MS);
    return () => clearTimeout(timer);
    // `input` stands for the list and the settings, which are new objects every time.
  }, [prices, wanted, input]);

  return { shown, failed, retry, working: !failed && shown?.input !== input };
}
