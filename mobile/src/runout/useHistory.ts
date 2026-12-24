import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { ListStore } from '../list/store.ts';
import { historyKey, LOCAL_HISTORY, storage } from '../storage.ts';
import type { Supabase } from '../supabase.ts';
import { openHistory } from './store.ts';
import type { HistoryStore, Remote } from './store.ts';
import type { Dismissal, Purchase } from './suggest.ts';

const TIMEOUT_MS = 15_000;
const PAGE = 500; // the API returns at most a thousand rows

/** With bad reception a request can hang for minutes. (React Native has no AbortSignal.timeout.) */
function timeout(ms: number): AbortSignal {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms);
  return stop.signal;
}

function remoteFor(supabase: Supabase, home: string): Remote {
  return {
    async readPurchases(from) {
      const all: Purchase[] = [];
      for (;;) {
        const { data, error } = await supabase.from('purchases').select('item_id, name, quantity, category, bought_at')
          .eq('household_id', home).gte('bought_at', new Date(from).toISOString())
          .order('bought_at').order('item_id').range(all.length, all.length + PAGE - 1)
          .abortSignal(timeout(TIMEOUT_MS));
        if (error) throw error;
        all.push(...data.map((row) => ({
          id: row.item_id as string, name: row.name as string, quantity: Number(row.quantity),
          category: row.category as string, at: Date.parse(row.bought_at as string),
        })));
        if (data.length < PAGE) return all;
      }
    },
    async sendDismissals(changes) {
      const { data, error } = await supabase.rpc('sync_dismissals', { p_household: home, p_changes: changes })
        .abortSignal(timeout(TIMEOUT_MS));
      if (error) throw error;
      return data as Dismissal[];
    },
  };
}

/** The purchase history that goes with an open list. null until both are open. */
export function useHistory(
  list: ListStore | null, remote: { supabase: Supabase; user: string; home: string } | null,
): HistoryStore | null {
  const [history, setHistory] = useState<HistoryStore | null>(null);
  const { supabase, user, home } = remote ?? {};

  useEffect(() => {
    if (!list) return;
    const key = supabase && user && home ? historyKey(user, home) : LOCAL_HISTORY;
    const opened = openHistory({
      list,
      load: () => storage.get(key),
      save: (text) => storage.set(key, text),
      remote: supabase && home ? remoteFor(supabase, home) : null,
    });
    setHistory(opened);
    const active = AppState.addEventListener('change', (state) => {
      if (state === 'active') void opened.refresh();
    });
    return () => {
      opened.close();
      active.remove();
      setHistory(null);
    };
  }, [list, supabase, user, home]);

  return history;
}
