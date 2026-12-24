import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { view } from '../list/list.ts';
import type { ListStore } from '../list/store.ts';
import { settingsOf } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { currentTrip } from '../shop/trip.ts';
import type { Supabase } from '../supabase.ts';
import { googlePlaces, hasGoogle } from './google.ts';
import { openFinder, shopFor } from './places.ts';
import type { Finder, Suggestions } from './places.ts';
import { samplePlaces } from './sample.ts';

// Expo replaces it when it bundles, so it must be written out in full.
const samples = process.env.EXPO_PUBLIC_SAMPLE_PLACES === '1' ? openFinder(samplePlaces) : null;

/** Shops nearby for this household. It is a new object whenever the places to look around change. */
export type Nearby = { credit: string; has: (category: string) => boolean; suggest: (category: string) => Promise<Suggestions> };

const nothing = () => () => {};

/** null while there is nowhere to look for shops, or the settings are not open yet: nothing is offered then. */
export function useNearby(list: ListStore | null, settings: SettingsStore | null, supabase: Supabase | null): Nearby | null {
  const finder = useFinder(supabase);
  const getSettings = () => settings?.get() ?? null;
  const chosen = useSyncExternalStore(settings?.subscribe ?? nothing, getSettings, getSettings);
  const getList = () => list?.get() ?? null;
  const shown = useSyncExternalStore(list?.subscribe ?? nothing, getList, getList);

  const known = chosen?.ready ? settingsOf(chosen.state) : null;
  const area = known?.area ?? null;
  // Only an accepted split says which branch the household is going to. The branches are all in Jerusalem.
  const main = known && shown ? currentTrip(known.trip, view(shown.state))?.main : undefined;
  const trip = main ? `${main}, ירושלים` : '';
  return useMemo(() => (!finder || area === null ? null : {
    credit: finder.credit,
    has: (category) => shopFor(category) !== null,
    suggest: (category) => finder.suggest(category, { area, trip }),
  }), [finder, area, trip]);
}

function useFinder(supabase: Supabase | null): Finder | null {
  const [finder, setFinder] = useState(samples);
  useEffect(() => {
    if (samples || !supabase) return;
    let done = false;
    const look = async () => {
      if (done || !(await hasGoogle(supabase)) || done) return;
      done = true;
      setFinder(openFinder(googlePlaces(supabase)));
    };
    void look();
    const active = AppState.addEventListener('change', (state) => { if (state === 'active') void look(); });
    return () => {
      done = true;
      active.remove();
    };
  }, [supabase]);
  return finder;
}
