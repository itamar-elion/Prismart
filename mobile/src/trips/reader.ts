import type { Supabase } from '../supabase.ts';
import { timeout } from '../supabase.ts';
import type { Reading } from './receipt.ts';
import type { TripLine } from './trips.ts';

/** The function itself gives up after two minutes. */
const TIMEOUT_MS = 140_000;

export type Failure = 'limit' | 'failed';
export type Reader = {
  /** Whether the function is there and has a key. Until then no receipt is offered to be read. */
  ready: () => Promise<boolean>;
  /** `photos` are JPEG in base64. */
  read: (photos: string[], lines: Pick<TripLine, 'name' | 'quantity' | 'expected'>[]) => Promise<Reading | Failure>;
};

/** Reads receipts through our own function (supabase/functions/read-receipt), which holds the key. */
export const receiptReader = (supabase: Supabase): Reader => ({
  ready: async () => {
    const { data } = await supabase.functions.invoke('read-receipt', { method: 'GET' });
    return (data as { ready?: boolean } | null)?.ready === true;
  },
  read: async (photos, lines) => {
    const { data, error } = await supabase.functions.invoke('read-receipt', {
      body: { photos, lines: lines.map(({ name, quantity, expected }) => ({ name, quantity, product: expected?.product ?? null })) },
      signal: timeout(TIMEOUT_MS),
    });
    if (error) return (error.context as Response | undefined)?.status === 429 ? 'limit' : 'failed';
    return data as Reading;
  },
});
