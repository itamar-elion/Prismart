import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { storage } from './storage.ts';
import type { Supabase } from './supabase.ts';

const TIMEOUT_MS = 15_000;

export type Remote = { supabase: Supabase; user: string; home: string };

type Options<Change, Answer> = {
  load: () => Promise<string | null>;
  save: (text: string) => Promise<unknown>;
  send: ((changes: Change[]) => Promise<Answer>) | null;
  isDenied: (error: unknown) => boolean;
};

/** What one kind of store is called on the phone and on the server. It must stay the same object between renders. */
export type Source<Store, Change, Answer> = {
  open: (options: Options<Change, Answer>) => Store;
  localKey: string;
  key: (user: string, home: string) => string;
  /** The function that takes the changes and returns everything. */
  rpc: string;
  /** A change in these tables means that there is something new to fetch. */
  tables: string[];
};

async function send<Change, Answer>(supabase: Supabase, rpc: string, home: string, changes: Change[]): Promise<Answer> {
  // With bad reception a request can hang for minutes, and nothing else is sent until it ends.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const { data, error } = await supabase.rpc(rpc, { p_household: home, p_changes: changes }).abortSignal(stop.signal);
    if (error) throw error;
    return data as Answer;
  } finally {
    clearTimeout(timer);
  }
}

/** The household's store; without a remote, the one of this phone alone. null until it is open. */
export function useSynced<Store extends { sync: () => Promise<void>; close: () => void }, Change, Answer>(
  source: Source<Store, Change, Answer>, remote: Remote | null,
): Store | null {
  const [store, setStore] = useState<Store | null>(null);
  const { supabase, user, home } = remote ?? {};

  useEffect(() => {
    const key = supabase && user && home ? source.key(user, home) : source.localKey;
    const opened = source.open({
      load: () => storage.get(key),
      save: (text) => storage.set(key, text),
      send: supabase && home ? (changes) => send(supabase, source.rpc, home, changes) : null,
      isDenied: (error) => (error as { message?: string }).message === 'not_a_member',
    });
    setStore(opened);

    // Coming back to the app is when reception may have returned, and when others may have changed something.
    const active = AppState.addEventListener('change', (state) => {
      if (state === 'active') void opened.sync();
    });
    // The event only says that something changed; the function brings the rest, so none can be missed or misordered.
    // Each store has a channel of its own: a table that the database doesn't have yet silences its whole channel.
    let channel = supabase && home ? supabase.channel(`${source.rpc}:${home}`) : null;
    for (const table of source.tables) {
      channel = channel?.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${home}` },
        () => void opened.sync()) ?? null;
    }
    channel?.subscribe((status) => { if (status === 'SUBSCRIBED') void opened.sync(); });

    return () => {
      opened.close();
      active.remove();
      if (channel) void supabase!.removeChannel(channel);
      setStore(null);
    };
  }, [source, supabase, user, home]);

  return store;
}
