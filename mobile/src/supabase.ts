import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import { AppState, Platform } from 'react-native';

// Supabase signs people in with PKCE and needs WebCrypto for it, which Hermes lacks. Without this it would quietly fall
// back to a weaker challenge.
if (Platform.OS !== 'web' && !globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      getRandomValues: Crypto.getRandomValues,
      randomUUID: Crypto.randomUUID,
      subtle: { digest: (_: 'SHA-256', data: BufferSource) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data) },
    },
  });
}

// Expo replaces these when it bundles, so they must be written out in full.
// Without them the app uses the live project. Both values are public: they are inside every copy of the app, and what they
// open is decided by row level security. An empty value turns the server off.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://vthiudykafqempxvtxyl.supabase.co';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_thP8Ervp8Q8D8r3seyN4hQ_gv42RI7I';

/** null when the server is turned off: the list is then kept on this phone only. */
export const supabase = url && key
  ? createClient(url, key, {
      auth: { storage: AsyncStorage, flowType: 'pkce', detectSessionInUrl: Platform.OS === 'web' },
    })
  : null;

export type Supabase = NonNullable<typeof supabase>;

if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** With bad reception a request can hang for minutes. (React Native has no AbortSignal.timeout.) */
export function timeout(ms: number): AbortSignal {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms);
  return stop.signal;
}
