import { useMemo, useSyncExternalStore } from 'react';
import { settingsOf } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { openFinder, shopFor } from './places.ts';
import type { Suggestions } from './places.ts';
import { samplePlaces } from './sample.ts';

// Expo replaces it when it bundles, so it must be written out in full.
const finder = process.env.EXPO_PUBLIC_SAMPLE_PLACES === '1' ? openFinder(samplePlaces) : null;

/** Shops nearby for this household. It is a new object whenever the settings it depends on change. */
export type Nearby = { credit: string; has: (category: string) => boolean; suggest: (category: string) => Promise<Suggestions> };

const nothing = () => () => {};

/** null while there is no source of places, or the settings are not open yet: nothing is offered then. */
export function useNearby(settings: SettingsStore | null): Nearby | null {
  const get = () => settings?.get() ?? null;
  const shown = useSyncExternalStore(settings?.subscribe ?? nothing, get, get);
  const { area, kosher } = shown?.ready ? settingsOf(shown.state) : { area: null, kosher: null };
  return useMemo(() => (!finder || area === null ? null : {
    credit: finder.credit,
    has: (category) => shopFor(category) !== null,
    suggest: (category) => finder.suggest(category, { area, kosher }),
  }), [area, kosher]);
}
