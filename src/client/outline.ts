// Track shapes for the small maps. Uses only the route, so it is quick.
import { CatmullRomCurve3, Vector3 } from 'three';
import { trackDef, type TrackId } from '@/shared/tracks';

const cache = new Map<TrackId, { road: string; river: string }>();
// The map is seen from above with the drive direction kept: x is mirrored, because left is +X in the game.
export const mapX = (x: number) => -x;
const path = (points: [number, number][], closed: boolean) => {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(mapX(x), 0, -z)), closed, 'centripetal');
  return `M${curve.getPoints(160).map((p) => `${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join('L')}${closed ? 'Z' : ''}`;
};
export function trackOutline(id: TrackId) {
  let shape = cache.get(id);
  if (!shape) {
    const def = trackDef(id);
    cache.set(id, (shape = { road: path(def.route, true), river: def.river ? path(def.river.points, false) : '' }));
  }
  return shape;
}
