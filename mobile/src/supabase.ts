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
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** null until the project is configured: the list is then kept on this phone only. */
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
