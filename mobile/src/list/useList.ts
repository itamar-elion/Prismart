import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { listKey, LOCAL_LIST, storage } from '../storage.ts';
import type { Supabase } from '../supabase.ts';
import type { Change, Snapshot } from './list.ts';
import { openList } from './store.ts';
import type { ListStore } from './store.ts';

const TIMEOUT_MS = 15_000;

async function send(supabase: Supabase, home: string, changes: Change[]): Promise<Snapshot> {
  // With bad reception a request can hang for minutes, and nothing else is sent until it ends.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const { data, error } = await supabase.rpc('sync_list', { p_household: home, p_changes: changes })
      .abortSignal(stop.signal);
    if (error) throw error;
    return data as Snapshot;
  } finally {
    clearTimeout(timer);
  }
}

/** The household's list; without a remote, the list of this phone alone. null until it is open. */
export function useList(remote: { supabase: Supabase; user: string; home: string } | null): ListStore | null {
  const [list, setList] = useState<ListStore | null>(null);
  const { supabase, user, home } = remote ?? {};

  useEffect(() => {
    const key = supabase && user && home ? listKey(user, home) : LOCAL_LIST;
    const opened = openList({
      load: () => storage.get(key),
      save: (text) => storage.set(key, text),
      send: supabase && home ? (changes) => send(supabase, home, changes) : null,
      isDenied: (error) => (error as { message?: string }).message === 'not_a_member',
    });
    setList(opened);

    // Coming back to the app is when reception may have returned, and when others may have changed the list.
    const active = AppState.addEventListener('change', (state) => {
      if (state === 'active') void opened.sync();
    });
    // The event only says that something changed; sync_list brings the list itself, so none can be missed or misordered.
    const filter = { schema: 'public', filter: `household_id=eq.${home}` };
    const channel = supabase && home
      ? supabase.channel(`list:${home}`)
          .on('postgres_changes', { event: '*', table: 'items', ...filter }, () => void opened.sync())
          .on('postgres_changes', { event: '*', table: 'category_places', ...filter }, () => void opened.sync())
          .on('postgres_changes', { event: '*', table: 'matches', ...filter }, () => void opened.sync())
          .subscribe((status) => { if (status === 'SUBSCRIBED') void opened.sync(); })
      : null;

    return () => {
      opened.close();
      active.remove();
      if (channel) void supabase!.removeChannel(channel);
      setList(null);
    };
  }, [supabase, user, home]);

  return list;
}
