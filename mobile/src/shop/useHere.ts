import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import type { Point } from '../nearby/places.ts';

const TIMEOUT_MS = 12_000;
/** A position this old still says which shops are close. */
const MAX_AGE_MS = 10 * 60_000;
/** Good enough to tell one street from the next. */
const ACCURACY_M = 300;

export type Here = {
  /** Kept only while the screen is open, and never sent anywhere. */
  at: Point | null;
  state: 'unasked' | 'looking' | 'known' | 'refused' | 'failed';
  /** Asks for permission when there is none yet. */
  find: () => Promise<boolean>;
};

async function position(): Promise<Point> {
  const last = await Location.getLastKnownPositionAsync({ maxAge: MAX_AGE_MS, requiredAccuracy: ACCURACY_M }).catch(() => null);
  const found = last ?? await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No position in time')), TIMEOUT_MS)),
  ]);
  return { lat: found.coords.latitude, lng: found.coords.longitude };
}

/** Where the phone is. Nobody is asked until they want something that needs it. */
export function useHere(): Here {
  const [here, setHere] = useState<Omit<Here, 'find'>>({ at: null, state: 'unasked' });

  const look = useCallback(async (allowed: Promise<{ granted: boolean }>, refused: Here['state']) => {
    try {
      if (!(await allowed).granted) {
        setHere({ at: null, state: refused });
        return false;
      }
      setHere((now) => ({ ...now, state: 'looking' }));
      setHere({ at: await position(), state: 'known' });
      return true;
    } catch {
      setHere({ at: null, state: 'failed' });
      return false;
    }
  }, []);

  // Whoever allowed it before sees the distances at once.
  useEffect(() => { void look(Location.getForegroundPermissionsAsync(), 'unasked'); }, [look]);

  const find = useCallback(() => look(Location.requestForegroundPermissionsAsync(), 'refused'), [look]);
  return { ...here, find };
}
