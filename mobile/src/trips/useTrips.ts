import { openStore } from '../list/store.ts';
import type { Shown } from '../list/store.ts';
import { LOCAL_TRIPS, tripsKey } from '../storage.ts';
import { useSynced } from '../useSynced.ts';
import type { Remote, Source } from '../useSynced.ts';
import { tripsModel } from './trips.ts';
import type { Answer, Change, TripsState } from './trips.ts';

export type TripsStore = {
  subscribe: (listener: () => void) => () => void;
  get: () => Shown<TripsState>;
  change: (edit: (state: TripsState) => TripsState) => void;
  sync: () => Promise<void>;
  close: () => void;
};

const TRIPS: Source<TripsStore, Change, Answer> = {
  open: (options) => openStore(tripsModel, options),
  localKey: LOCAL_TRIPS, key: tripsKey, rpc: 'sync_trips', tables: ['trips'],
};

/** The household's trips; without a remote, those of this phone alone. null until they are open. */
export const useTrips = (remote: Remote | null): TripsStore | null => useSynced(TRIPS, remote);
