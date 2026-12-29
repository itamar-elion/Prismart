// How far the branches are, and which part of the map shows them.
import { metersBetween } from '../nearby/places.ts';
import type { Point } from '../nearby/places.ts';
import { BRANCH_POINTS } from './branchPoints.ts';

/** Where a branch is. null: its address was not found, and nothing is guessed. */
export function pointOf({ id }: { id: string }): Point | null {
  const found = BRANCH_POINTS[id];
  return found ? { lat: found[0], lng: found[1] } : null;
}

/** In a straight line. null: one of the two is not known. */
export function metersTo(from: Point | null, shop: { id: string }): number | null {
  const at = pointOf(shop);
  return from && at ? metersBetween(from, at) : null;
}

/** "700 מ׳", "2.4 ק״מ" */
export function farText(meters: number): string {
  return meters < 950 ? `${Math.max(1, Math.round(meters / 100)) * 100} מ׳` : `${(meters / 1000).toFixed(1)} ק״מ`;
}

export type Area = { center: Point; lat: number; lng: number };

/** The least degrees a map shows, about a kilometre: one point has no size of its own. */
const LEAST = 0.01;

/** The part of the map that has all the points, with room around them. */
export function areaOf(points: Point[]): Area | null {
  if (!points.length) return null;
  const [lats, lngs] = [points.map(({ lat }) => lat), points.map(({ lng }) => lng)];
  const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  return {
    center: { lat: (south + north) / 2, lng: (west + east) / 2 },
    lat: Math.max(LEAST, (north - south) * 1.35), lng: Math.max(LEAST, (east - west) * 1.35),
  };
}
