import { openStore } from '../list/store.ts';
import type { Shown } from '../list/store.ts';
import { LOCAL_SETTINGS, settingsKey } from '../storage.ts';
import { useSynced } from '../useSynced.ts';
import type { Remote, Source } from '../useSynced.ts';
import { settingsModel } from './settings.ts';
import type { Choice, SettingsState } from './settings.ts';

export type SettingsStore = {
  subscribe: (listener: () => void) => () => void;
  get: () => Shown<SettingsState>;
  change: (edit: (state: SettingsState) => SettingsState) => void;
  sync: () => Promise<void>;
  close: () => void;
};

const SETTINGS: Source<SettingsStore, Choice, Choice[]> = {
  open: (options) => openStore(settingsModel, options),
  localKey: LOCAL_SETTINGS, key: settingsKey, rpc: 'sync_settings', tables: ['household_settings'],
};

/** The household's settings; without a remote, those of this phone alone. null until they are open. */
export const useSettings = (remote: Remote | null): SettingsStore | null => useSynced(SETTINGS, remote);
