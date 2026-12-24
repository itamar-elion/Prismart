import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { storage } from '../storage.ts';
import type { Supabase } from '../supabase.ts';
import { authCode, cannotReturnTo } from './redirect.ts';

const USER = 'user';

/** Who is signed in: undefined while finding out, null for nobody. */
export function useUser(supabase: Supabase): string | null | undefined {
  const [user, setUser] = useState<string | null>();

  useEffect(() => {
    let closed = false;
    const settle = (id: string | null) => {
      if (closed) return;
      setUser(id);
      void (id ? storage.set(USER, id) : storage.remove(USER));
    };

    // Without reception Supabase cannot renew an expired session, and reports nobody. The list must still open, so the
    // last known person counts until the server says otherwise.
    void storage.get(USER).then((id) => {
      if (id && !closed) setUser((current) => (current === undefined ? id : current));
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) return settle(session.user.id);
      if (event === 'SIGNED_OUT') return settle(null);
      if (event !== 'INITIAL_SESSION') return;
      // Calls to Supabase from inside this callback would wait for it forever.
      setTimeout(async () => {
        const { data: now, error } = await supabase.auth.getSession();
        if (now.session) settle(now.session.user.id);
        else if (!isAuthRetryableFetchError(error) || !(await storage.get(USER))) settle(null);
      });
    });

    // Android may close the app while the browser is open, and then starts it again with the answer.
    const opened = Platform.OS === 'web' ? null : Linking.getLinkingURL();
    const code = opened && authCode(opened);
    if (code) void supabase.auth.exchangeCodeForSession(code);

    return () => {
      closed = true;
      data.subscription.unsubscribe();
    };
  }, [supabase]);

  return user;
}

export type SignInResult = 'done' | 'cancelled' | 'needs-tunnel' | 'failed';

export async function signInWithGoogle(supabase: Supabase): Promise<SignInResult> {
  const redirectTo = Linking.createURL('auth');
  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    return error ? 'failed' : 'done';
  }
  if (cannotReturnTo(redirectTo)) return 'needs-tunnel';

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google', options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) return 'failed';
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return 'cancelled';
  const code = authCode(result.url);
  if (!code) return 'failed';
  return (await supabase.auth.exchangeCodeForSession(code)).error ? 'failed' : 'done';
}
