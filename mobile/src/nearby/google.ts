import type { Supabase } from '../supabase.ts';
import { shopFor } from './places.ts';
import type { Place, PlaceSource, Point } from './places.ts';

/** Real shops, through our own function (supabase/functions/places), which holds the key. */
export function googlePlaces(supabase: Supabase): PlaceSource {
  const ask = async <T>(body: object): Promise<T> => {
    const { data, error } = await supabase.functions.invoke('places', { body });
    if (error) throw error;
    return data as T;
  };
  return {
    // Google asks for its name exactly like this.
    credit: 'Google Maps',
    locate: async (text) => (await ask<{ at: Point | null }>({ text })).at,
    search: async (category, around) => (await ask<{ places: Place[] }>({ text: shopFor(category), around })).places,
  };
}

/** Whether the function is there and has a key. Until then nothing is offered. */
export async function hasGoogle(supabase: Supabase): Promise<boolean> {
  const { data } = await supabase.functions.invoke('places', { method: 'GET' });
  return (data as { ready?: boolean } | null)?.ready === true;
}
