import { useCallback, useEffect, useState } from 'react';
import { carryOver, restore, view } from './list/list.ts';
import { carryOver as carryHistory, restore as restoreHistory } from './runout/history.ts';
import { carrySettings, settingsModel } from './settings/settings.ts';
import {
  historyKey, listKey, LOCAL_HISTORY, LOCAL_LIST, LOCAL_SETTINGS, LOCAL_TRIPS, settingsKey, storage, tripsKey,
} from './storage.ts';
import type { Supabase } from './supabase.ts';
import { carryTrips, tripsModel } from './trips/trips.ts';

/** The household to show: undefined while finding out, null when the person has none yet. */
export function useHome(supabase: Supabase, user: string) {
  const [home, setHome] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const key = `home:${user}`;

  const choose = useCallback(async (id: string | null) => {
    setHome(id);
    await (id ? storage.set(key, id) : storage.remove(key));
  }, [key]);

  const refresh = useCallback(async () => {
    setFailed(false);
    // Whoever joined a second household wants to see that one.
    const { data, error } = await supabase.from('household_members').select('household_id')
      .eq('user_id', user).order('joined_at', { ascending: false }).limit(1);
    if (error) setFailed(true);
    else await choose(data[0]?.household_id ?? null);
  }, [supabase, user, choose]);

  useEffect(() => {
    void storage.get(key).then((id) => {
      if (id) setHome((current) => (current === undefined ? id : current));
      return refresh();
    });
  }, [key, refresh]);

  return { home, failed, refresh, choose };
}

/** Opens a household, and brings along the list, the purchases, the settings and the trips that were kept on this phone until now. */
export async function createHome(supabase: Supabase, user: string, id: string): Promise<string> {
  const { error } = await supabase.rpc('create_household', { p_id: id });
  if (error) throw error;
  const local = restore(await storage.get(LOCAL_LIST));
  const { items } = view(local);
  const past = carryHistory(restoreHistory(await storage.get(LOCAL_HISTORY)), items);
  if (items.length || past.list.length) {
    const list = carryOver(local);
    await storage.set(listKey(user, id), JSON.stringify({ ...list, queue: [...list.queue, ...past.list] }));
    await storage.set(historyKey(user, id), JSON.stringify(past.history));
    await storage.remove(LOCAL_LIST);
    await storage.remove(LOCAL_HISTORY);
  }
  const settings = carrySettings(settingsModel.restore(await storage.get(LOCAL_SETTINGS)));
  if (settings.queue.length) {
    await storage.set(settingsKey(user, id), JSON.stringify(settings));
    await storage.remove(LOCAL_SETTINGS);
  }
  const trips = carryTrips(tripsModel.restore(await storage.get(LOCAL_TRIPS)));
  if (trips.queue.length) {
    await storage.set(tripsKey(user, id), JSON.stringify(trips));
    await storage.remove(LOCAL_TRIPS);
  }
  return id;
}

const INVITE_PROBLEMS: Record<string, string> = {
  invite_not_found: 'הקוד לא נמצא. כדאי לבדוק שהוא הועתק במלואו.',
  invite_used: 'כבר השתמשו בקוד הזה. צריך לבקש קוד חדש.',
  invite_expired: 'תוקף הקוד פג. צריך לבקש קוד חדש.',
};

export async function joinHome(supabase: Supabase, code: string): Promise<{ home: string } | { problem: string }> {
  const { data, error } = await supabase.rpc('join_household', { p_code: code });
  if (!error) return { home: data as string };
  return { problem: INVITE_PROBLEMS[error.message] ?? 'אין חיבור כרגע. כדאי לנסות שוב.' };
}

export async function createInvite(supabase: Supabase, home: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('create_invite', { p_household: home });
  if (error) return null;
  const { code } = data as { code: string };
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}
