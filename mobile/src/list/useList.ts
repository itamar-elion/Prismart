import { listKey, LOCAL_LIST } from '../storage.ts';
import { useSynced } from '../useSynced.ts';
import type { Remote, Source } from '../useSynced.ts';
import type { Change, Snapshot } from './list.ts';
import { openList } from './store.ts';
import type { ListStore } from './store.ts';

const LIST: Source<ListStore, Change, Snapshot> = {
  open: openList, localKey: LOCAL_LIST, key: listKey, rpc: 'sync_list', tables: ['items', 'category_places', 'matches'],
};

/** The household's list; without a remote, the list of this phone alone. null until it is open. */
export const useList = (remote: Remote | null): ListStore | null => useSynced(LIST, remote);
