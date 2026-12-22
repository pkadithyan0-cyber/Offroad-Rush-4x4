// The shape of the world: the track route and the ground height.
// There are no graphics here. Physics and visuals both read this same data,
// so the ground you see is exactly the ground the wheels touch.
import { CatmullRomCurve3, Vector3 } from 'three';
import { fbm, smoothstep, lerp, clamp } from './noise.js';

export const WORLD_SIZE = 500; // metres
export const CELLS = 200; // grid squares along each side
export const CELL = WORLD_SIZE / CELLS;
export const ROAD_HALF_WIDTH = 6;
const HALF = WORLD_SIZE / 2;
const ROW = CELLS + 1;

// Edit these [x, z] points to change the route.
const ROUTE = [
  [0, -150], [70, -140], [130, -105], [150, -40], [105, 0], [125, 55],
  [140, 115], [75, 150], [20, 115], [-40, 130], [-105, 145], [-150, 90],
  [-120, 30], [-75, 0], [-110, -50], [-140, -110], [-70, -125],
];

function naturalHeight(x, z) {
  const r = Math.hypot(x, z);
  const hills = fbm(x * 0.011 + 5, z * 0.011 + 9, 4) * 20;
  const centre = 26 * Math.exp(-((r / 48) ** 2)) * (1 + fbm(x * 0.05, z * 0.05, 3) * 0.6);
  const rim = smoothstep(192, 255, r) * (58 + fbm(x * 0.03, z * 0.03, 4) * 45);
  return hills + centre + rim;
}

function buildTrack() {
  const curve = new CatmullRomCurve3(ROUTE.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal');
  curve.arcLengthDivisions = 2000;
  const count = 800;
  const points = curve.getSpacedPoints(count).slice(0, count);
  const length = curve.getLength();

  // The road follows the hills, but smoothed so that it is drivable.
  let heights = points.map((p) => naturalHeight(p.x, p.z));
  const window = 22;
  for (let pass = 0; pass < 2; pass++) {
    heights = heights.map((_, i) => {
      let sum = 0;
      for (let k = -window; k <= window; k++) sum += heights[(i + k + count) % count];
      return sum / (window * 2 + 1);
    });
  }
  // Rolling bumps that make the suspension work, fading in and out around the lap.
  const waves = Math.round(length / 21);
  points.forEach((p, i) => {
    const t = (i / count) * Math.PI * 2;
    const strength = Math.max(0, Math.sin(t * 3 - 1.2));
    p.y = heights[i] + Math.sin(t * waves) * 0.3 * strength;
  });
  return { points, length };
}

export const track = buildTrack();

export function nearestTrackIndex(x, z) {
  let best = Infinity, index = 0;
  const { points } = track;
  for (let i = 0; i < points.length; i++) {
    const d = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
    if (d < best) { best = d; index = i; }
  }
  return index;
}

/** Heights and distance-to-road for every grid corner. Index = xCell * ROW + zCell. */
function buildGround() {
  const heights = new Float32Array(ROW * ROW);
  const roadDistance = new Float32Array(ROW * ROW);
  for (let ix = 0; ix < ROW; ix++) {
    for (let iz = 0; iz < ROW; iz++) {
      const x = ix * CELL - HALF, z = iz * CELL - HALF;
      const p = track.points[nearestTrackIndex(x, z)];
      const d = Math.hypot(p.x - x, p.z - z);
      const blend = smoothstep(ROAD_HALF_WIDTH + 2, ROAD_HALF_WIDTH + 24, d);
      const rough = fbm(x * 0.21, z * 0.21, 2) * lerp(0.22, 0.8, blend);
      heights[ix * ROW + iz] = lerp(p.y, naturalHeight(x, z), blend) + rough;
      roadDistance[ix * ROW + iz] = d;
    }
  }
  return { heights, roadDistance };
}

export const ground = buildGround();

// Uses the same two triangles per square as the physics heightfield.
function sample(grid, x, z) {
  const gx = clamp((x + HALF) / CELL, 0, CELLS - 0.0001);
  const gz = clamp((z + HALF) / CELL, 0, CELLS - 0.0001);
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const i = ix * ROW + iz;
  const h00 = grid[i], h01 = grid[i + 1], h10 = grid[i + ROW], h11 = grid[i + ROW + 1];
  return fx + fz < 1
    ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
    : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}

export const heightAt = (x, z) => sample(ground.heights, x, z);
export const roadDistanceAt = (x, z) => sample(ground.roadDistance, x, z);

export function slopeAt(x, z) {
  return Math.hypot(
    heightAt(x + 1.5, z) - heightAt(x - 1.5, z),
    heightAt(x, z + 1.5) - heightAt(x, z - 1.5),
  ) / 3;
}

/** A position and direction on the track, used for the start line and for resets. */
export function trackPose(index) {
  const { points } = track;
  const n = points.length;
  const a = points[index % n], b = points[(index + 3) % n];
  return { x: a.x, y: heightAt(a.x, a.z), z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
}
