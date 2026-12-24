import { useSyncExternalStore } from 'react';
import { settingsOf } from '../settings/settings.ts';
import type { Trip } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';

const NEVER = () => () => undefined;

/** The split the household last accepted. null before the settings are open. */
export function useTrip(settings: SettingsStore | null): Trip | null {
  const get = () => settings?.get() ?? null;
  const shown = useSyncExternalStore(settings?.subscribe ?? NEVER, get, get);
  return shown && settingsOf(shown.state).trip;
}
