// The shape of the world: road, river, ground height, checkpoints and obstacles.
// There are no graphics here. Physics, visuals and the game server all read this same
// data, so the ground you see is exactly the ground the wheels touch.
import { CatmullRomCurve3, Vector3 } from 'three';
import { clamp, createRandom, fbm, lerp, smoothstep } from './noise';
import { trackDef, type TrackDef, type TrackId } from './tracks';

export const WORLD_SIZE = 500; // metres
export const CELLS = 250; // grid squares along each side
export const CELL = WORLD_SIZE / CELLS;
export const ROAD_HALF_WIDTH = 6;
export const TRACK_POINTS = 800;
export const GATES = 8; // checkpoints per lap, including the finish line
/** A checkpoint counts within this distance of the road centre. */
export const GATE_HALF_WIDTH = 13;
const HALF = WORLD_SIZE / 2;
const ROW = CELLS + 1;
const FORD_DEPTH = 0.5;
const RIVER_DEPTH = 1.5;
/** Half the width of a bridge deck. */
export const DECK_HALF = 6.2;
/** Bridges reach this many track points onto solid ground at both ends. */
const DECK_LAP = 4;
const BRIDGE_CLEARANCE = 6;
const PIER_CLEARANCE = 3.6;
const SEA_DEPTH = 1.7;
export const PATH_HALF_WIDTH = 3.6;
/** The full-width jumps: a wedge that rises in the driving direction. */
export const JUMP = { width: 10.4, length: 7, rise: 1.1 };

export interface Pose { x: number; y: number; z: number; yaw: number }
export interface Gate { index: number; x: number; y: number; z: number; tx: number; tz: number }
export type ObstacleKind = 'log' | 'boulder' | 'ramp' | 'tyres';
export interface Obstacle { kind: ObstacleKind; index: number; x: number; y: number; z: number; yaw: number; pitch: number; size: number }
/** A stretch of road on a deck, from one track position to another. */
export interface Bridge { from: number; to: number; overSea: boolean }
/** A full-width wooden jump. */
export interface Jump { index: number; x: number; y: number; z: number; yaw: number; pitch: number }
export interface Shortcut { points: Point[]; /** Where it leaves and rejoins the road. */ from: number; to: number; length: number }
/** One piece of guard rail along a drop. */
export interface Barrier { x: number; y: number; z: number; yaw: number; pitch: number; length: number }
/** An arrow board on the outside of a sharp bend. `turn` is 1 for a left-hand bend and -1 for a right-hand one. */
export interface Arrow { x: number; y: number; z: number; yaw: number; turn: 1 | -1 }
interface Point { x: number; y: number; z: number }

const spaced = (points: [number, number][], count: number, closed: boolean) => {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), closed, 'centripetal');
  curve.arcLengthDivisions = 2000;
  const list: Point[] = curve.getSpacedPoints(closed ? count : count - 1).slice(0, count);
  return { list, length: curve.getLength() };
};

export class World {
  readonly def: TrackDef;
  readonly points: Point[];
  readonly length: number;
  /** Null on dry maps. */
  readonly river: { points: Point[]; half: number } | null;
  readonly heights = new Float32Array(ROW * ROW);
  readonly gates: Gate[];
  readonly obstacles: Obstacle[];
  /** Track positions where the road crosses the river. */
  readonly fords: number[];
  readonly bridges: Bridge[] = [];
  readonly shortcuts: Shortcut[];
  readonly jumps: Jump[];
  readonly barriers: Barrier[];
  readonly arrows: Arrow[];
  readonly huts: { x: number; z: number; yaw: number }[];
  private readonly roadDistance = new Float32Array(ROW * ROW);

  constructor(def: TrackDef) {
    this.def = def;
    const road = spaced(def.route, TRACK_POINTS, true);
    this.points = road.list;
    this.length = road.length;
    this.river = def.river && { points: spaced(def.river.points, 220, false).list, half: def.river.width / 2 };
    this.shapeRoad();
    this.fords = this.placeRiver();
    this.points.forEach((p, i) => { if (!this.nearBridge(i, 60)) p.y = this.carve(p.y, p.x, p.z, FORD_DEPTH); });
    if (this.river) this.limitSlopes((i) => this.nearBridge(i, 1) || this.nearestRiver(this.points[i].x, this.points[i].z).distance < this.river!.half + 3);
    this.shortcuts = (def.shortcuts ?? []).map((route) => this.shapeShortcut(route));
    this.buildGround();
    this.gates = Array.from({ length: GATES }, (_, i) => this.gateAt(Math.round((i * TRACK_POINTS) / GATES)));
    this.jumps = this.placeJumps();
    this.obstacles = this.placeObstacles();
    this.barriers = this.placeBarriers();
    this.arrows = this.placeArrows();
    this.huts = (def.sea?.huts ?? []).map(([x, z, yaw]) => ({ x, z, yaw }));
  }

  // ---------- Building ----------
  /** Metres out to sea. Negative on land, and far from any coast. */
  seaAt(x: number, z: number) {
    const { sea } = this.def;
    if (!sea) return -999;
    let out = -999;
    for (const [nx, nz, offset] of sea.coasts) out = Math.max(out, x * nx + z * nz - offset);
    for (const [bx, bz, radius] of sea.bays) out = Math.max(out, radius - Math.hypot(x - bx, z - bz));
    return out < -120 ? out : out + fbm(x * 0.02 + 70, z * 0.02 + 3, 3) * 14;
  }

  private naturalHeight(x: number, z: number) {
    const { sea } = this.def;
    if (!sea) return this.landHeight(x, z);
    const out = this.seaAt(x, z), land = out > 20 ? 0 : this.landHeight(x, z);
    // Dunes, then a broad flat beach, then a gently falling sea bed.
    const beach = sea.level + 1.5 + fbm(x * 0.05, z * 0.05, 2) * 0.5;
    const shore = lerp(land, beach, smoothstep(-62, -20, out));
    return lerp(shore, sea.level - SEA_DEPTH, smoothstep(-9, 26, out));
  }

  private landHeight(x: number, z: number) {
    const { seed, hills: height, centre: middle } = this.def;
    const r = Math.hypot(x, z);
    if (this.def.theme === 'desert') {
      // Dunes: long ridges, gentle on the windward side and steeper on the other.
      const bend = fbm(x * 0.008 + seed, z * 0.008, 3) * 5;
      const wave = (x * 0.8 + z * 0.6) * 0.021 + bend, t = wave - Math.floor(wave);
      const ridge = t < 0.68 ? smoothstep(0, 0.68, t) : 1 - smoothstep(0.68, 1, t);
      const size = 0.45 + 0.55 * smoothstep(-0.2, 0.35, fbm(x * 0.006 + 31, z * 0.006 + seed, 2));
      return ridge * height * size + fbm(x * 0.013 + seed, z * 0.013, 3) * height * 0.6 + smoothstep(185, 255, r) * (20 + ridge * 26);
    }
    const hills = fbm(x * 0.011 + 5 + seed, z * 0.011 + 9 + seed, 4) * height;
    const centre = middle * Math.exp(-((r / 48) ** 2)) * (1 + fbm(x * 0.05 + seed, z * 0.05, 3) * 0.6);
    const rim = smoothstep(196, 255, r) * (58 + fbm(x * 0.03 + seed, z * 0.03, 4) * 45);
    return hills + centre + rim;
  }

  /** The road follows the hills, but smoothed so that it is drivable. */
  private shapeRoad() {
    const { points } = this, count = points.length;
    const { sea, lifts = [] } = this.def, metres = this.length / count;
    let heights = points.map((p) => Math.max(this.naturalHeight(p.x, p.z), sea && this.seaAt(p.x, p.z) > -12 ? sea.level + PIER_CLEARANCE : -Infinity));
    const window = 22;
    for (let pass = 0; pass < 2; pass++) {
      heights = heights.map((_, i) => {
        let sum = 0;
        for (let k = -window; k <= window; k++) sum += heights[(i + k + count) % count];
        return sum / (window * 2 + 1);
      });
    }
    // Rolling bumps that make the suspension work, fading in and out around the lap.
    const waves = Math.round(this.length / 21);
    points.forEach((p, i) => {
      const t = (i / count) * Math.PI * 2;
      p.y = heights[i] + Math.sin(t * waves) * 0.3 * Math.max(0, Math.sin(t * 3 - 1.2));
      // Planned climbs, crests and dips
      for (const [at, reach, height] of lifts) {
        const d = Math.abs(i / count - at), gap = Math.min(d, 1 - d) * this.length;
        if (gap < reach) p.y += height * (0.5 + 0.5 * Math.cos((gap / reach) * Math.PI));
      }
    });
    this.limitSlopes(() => false);
    if (!sea) return;
    // Where the road runs over the sea it stands on a pier.
    const wet = points.map((p) => this.seaAt(p.x, p.z) > -4), margin = Math.round(9 / metres);
    for (let i = 0; i < count; i++) {
      if (!wet[i] || wet[(i + count - 1) % count]) continue;
      let to = i;
      while (wet[(to + 1) % count] && to < i + count) to++;
      if ((to - i) * metres > 12) this.addBridge(i - margin, to + margin, true);
    }
  }

  /** No slope is steeper than every vehicle can climb. Fixed points keep their height. */
  private limitSlopes(fixed: (index: number) => boolean) {
    const { points } = this, n = points.length, steepest = (0.23 * this.length) / n, held = points.map((_, i) => fixed(i));
    for (let pass = 0; pass < 400; pass++) {
      points.forEach((p, i) => {
        const k = (i + 1) % n, q = points[k], rise = q.y - p.y, extra = Math.abs(rise) - steepest;
        if (extra <= 0 || (held[i] && held[k])) return;
        const move = Math.sign(rise) * extra;
        if (!held[i]) p.y += held[k] ? move : move / 2;
        if (!held[k]) q.y -= held[i] ? move : move / 2;
      });
    }
  }

  private addBridge(from: number, to: number, overSea: boolean) {
    const last = this.bridges.at(-1);
    if (last && from - last.to < 12) last.to = to; else this.bridges.push({ from, to, overSea });
    // Level the deck between its ends, with a slight arch.
    const { points } = this, n = points.length, at = (i: number) => points[((i % n) + n) % n], a = at(from).y, b = at(to).y;
    for (let i = from; i <= to; i++) {
      const t = (i - from) / (to - from);
      at(i).y = lerp(at(i).y, lerp(a, b, t) + Math.sin(t * Math.PI) * 0.7, smoothstep(0, 0.2, Math.min(t, 1 - t)));
    }
  }
  /** True on a bridge, or within some track points of one. */
  nearBridge(index: number, margin = 0) {
    const n = TRACK_POINTS;
    return this.bridges.some(({ from, to }) => ((((index - from + margin) % n) + n) % n) <= to - from + margin * 2);
  }

  /** Sets the water level so that it meets the road at every crossing. Returns the crossings. */
  private placeRiver() {
    if (!this.river) return [];
    const { points: river } = this.river;
    const crossings: { at: number; index: number; y: number }[] = [];
    let previous = Infinity, falling = false;
    river.forEach((r, at) => {
      const index = this.nearestIndex(r.x, r.z);
      const d = Math.hypot(this.points[index].x - r.x, this.points[index].z - r.z);
      if (d > previous && falling && previous < 3) {
        const i = this.nearestIndex(river[at - 1].x, river[at - 1].z);
        crossings.push({ at: at - 1, index: i, y: this.points[i].y - 0.5 });
      }
      falling = d < previous;
      previous = d;
    });
    if (!crossings.length) throw new Error(`${this.def.name}: the river must cross the road`);
    // Some crossings are bridges. The river keeps the level of the nearest ford, or lies deeper, and the road climbs to clear it.
    const bridged = this.def.bridges ?? [], fords = crossings.filter((_, k) => !bridged.includes(k)), metres = this.length / TRACK_POINTS;
    crossings.forEach((c, k) => {
      if (!bridged.includes(k)) return;
      const road = this.points[c.index].y, ford = [...fords].sort((a, b) => Math.abs(a.at - c.at) - Math.abs(b.at - c.at))[0];
      c.y = Math.max(ford ? Math.min(ford.y, road - 2) : road - 8, road - 10);
      const climb = Math.max(0, c.y + BRIDGE_CLEARANCE - road), reach = Math.max(70, climb * 16);
      this.points.forEach((p, i) => {
        const d = Math.abs(i - c.index), gap = Math.min(d, TRACK_POINTS - d) * metres;
        if (gap < reach) p.y += climb * (0.5 + 0.5 * Math.cos((gap / reach) * Math.PI));
      });
      // Wide enough for the river, also where the road crosses it at an angle
      const span = (step: number) => { let i = c.index; while (this.nearestRiver(this.points[(i + TRACK_POINTS) % TRACK_POINTS].x, this.points[(i + TRACK_POINTS) % TRACK_POINTS].z).distance < this.river!.half + 11) i += step; return i; };
      this.addBridge(span(-1), span(1), false);
    });
    river.forEach((r, at) => {
      const next = crossings.findIndex((c) => c.at >= at);
      if (next === 0) r.y = crossings[0].y;
      else if (next < 0) r.y = crossings.at(-1)!.y;
      else {
        const a = crossings[next - 1], b = crossings[next];
        r.y = lerp(a.y, b.y, smoothstep(a.at, b.at, at));
      }
    });
    return fords.map((c) => c.index);
  }

  private nearestRiver(x: number, z: number) {
    let best = Infinity, level = 0;
    for (const p of this.river?.points ?? []) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) { best = d; level = p.y; }
    }
    return { distance: Math.sqrt(best), level };
  }

  /** Cuts the river bed into a height, and keeps the banks above the water. */
  private carve(height: number, x: number, z: number, depth: number) {
    if (!this.river) return height;
    const { distance, level } = this.nearestRiver(x, z);
    const { half } = this.river;
    if (distance > half + 48) return height;
    const dry = lerp(Math.max(height, level + 0.8), height, smoothstep(half + 20, half + 48, distance));
    const bank = lerp(level + 0.8, dry, smoothstep(half + 1, half + 26, distance));
    return lerp(level - depth, bank, smoothstep(half - 4, half + 2.5, distance));
  }

  /** An alternative way across a bend: narrower and rougher than the road. */
  private shapeShortcut(route: [number, number][]): Shortcut {
    const { list, length } = spaced(route, 60, false), from = this.nearestIndex(list[0].x, list[0].z), to = this.nearestIndex(list.at(-1)!.x, list.at(-1)!.z);
    const a = this.points[from].y, b = this.points[to].y;
    let y = list.map((p) => this.carve(this.naturalHeight(p.x, p.z), p.x, p.z, FORD_DEPTH));
    for (let pass = 0; pass < 3; pass++) y = y.map((_, i) => { let sum = 0, n = 0; for (let k = Math.max(0, i - 6); k <= Math.min(59, i + 6); k++) { sum += y[k]; n++; } return sum / n; });
    list.forEach((p, i) => {
      const t = i / 59, straight = lerp(a, b, t);
      // Follows the land, but never far above or below a straight line, and with a crest to jump from.
      p.y = straight + clamp(y[i] - straight, -2.5, 2.5) * Math.sin(t * Math.PI) + Math.max(0, 1 - Math.abs(t - 0.5) * 9) * 0.9;
    });
    return { points: list, from, to, length };
  }
  private nearestPath(x: number, z: number) {
    let best = Infinity, y = 0;
    for (const { points } of this.shortcuts) for (const p of points) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; y = p.y; } }
    return { distance: Math.sqrt(best), y };
  }
  pathDistanceAt(x: number, z: number) { return this.nearestPath(x, z).distance; }

  /** Heights and distance-to-road for every grid corner. Index = xCell * ROW + zCell. */
  private buildGround() {
    for (let ix = 0; ix < ROW; ix++) {
      for (let iz = 0; iz < ROW; iz++) {
        const x = ix * CELL - HALF, z = iz * CELL - HALF;
        const index = this.nearestIndex(x, z), p = this.points[index];
        const d = Math.hypot(p.x - x, p.z - z);
        // Cliffs start close to the road. Elsewhere the land rises and falls gently.
        const blend = this.nearBridge(index) ? 1 : smoothstep(ROAD_HALF_WIDTH + 2, ROAD_HALF_WIDTH + (this.def.verge ?? 24), d);
        let land = this.carve(this.naturalHeight(x, z), x, z, RIVER_DEPTH);
        if (this.nearBridge(index) && d < 14) land = Math.min(land, p.y - 3); // open air below the deck
        const path = this.shortcuts.length ? this.nearestPath(x, z) : null;
        const off = path ? smoothstep(PATH_HALF_WIDTH + 1, PATH_HALF_WIDTH + 14, path.distance) : 1;
        if (path) land = lerp(path.y, land, off);
        const wild = this.def.theme === 'desert' ? 0.3 : 0.8;
        const rough = fbm(x * 0.21, z * 0.21, 2) * (this.nearBridge(index, 9) && d < 12 ? 0 : lerp(0.14 * this.def.rough, lerp(0.35, wild, off), blend));
        this.heights[ix * ROW + iz] = lerp(p.y, land, blend) + rough;
        this.roadDistance[ix * ROW + iz] = d;
      }
    }
  }

  private gateAt(index: number): Gate {
    const p = this.trackPose(index);
    return { index, x: p.x, y: p.y, z: p.z, tx: Math.sin(p.yaw), tz: Math.cos(p.yaw) };
  }

  private placeJumps(): Jump[] {
    return (this.def.jumps ?? []).map((at) => {
      const index = Math.round(at * TRACK_POINTS), { x, z, yaw } = this.trackPose(index), sin = Math.sin(yaw), cos = Math.cos(yaw);
      const back = this.heightAt(x - sin * 3.5, z - cos * 3.5), front = this.heightAt(x + sin * 3.5, z + cos * 3.5);
      return { index, x, z, yaw, y: (back + front) / 2, pitch: Math.atan2(front - back, 7) };
    });
  }

  /** Guard rails wherever the ground falls away beside the road. */
  private placeBarriers() {
    const list: Barrier[] = [], step = 3, apart = (a: number, b: number) => { const d = Math.abs(a - b) % TRACK_POINTS; return Math.min(d, TRACK_POINTS - d); };
    for (const side of [-1, 1]) {
      const drop: boolean[] = [];
      for (let i = 0; i < TRACK_POINTS; i += step) {
        const p = this.trackPose(i), at = (o: number) => this.groundAt(p.x + Math.cos(p.yaw) * o * side, p.z - Math.sin(p.yaw) * o * side);
        drop.push(p.y - Math.min(at(11), at(14), at(18)) > 2.6);
      }
      drop.forEach((_, k) => {
        const i = k * step, n = drop.length;
        // No single pieces, and no gaps of one piece
        const here = (drop[k] && (drop[(k + 1) % n] || drop[(k + n - 1) % n])) || (drop[(k + 1) % n] && drop[(k + n - 1) % n]);
        if (!here || this.nearBridge(i, -2) || this.fords.some((f) => apart(f, i) < 16) || this.gates.some((g) => apart(g.index, i) < 4)) return;
        const a = this.trackPose(i, 7.3 * side), b = this.trackPose(i + step, 7.3 * side), length = Math.hypot(b.x - a.x, b.z - a.z);
        const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
        if (length < 0.8 || this.roadDistanceAt(x, z) < ROAD_HALF_WIDTH + 0.4) return; // folded up on the inside of a hairpin
        if (this.shortcuts.length && this.pathDistanceAt(x, z) < PATH_HALF_WIDTH + 3) return;
        const ya = this.groundAt(a.x, a.z), yb = this.groundAt(b.x, b.z);
        list.push({ x, z, y: (ya + yb) / 2, yaw: Math.atan2(b.x - a.x, b.z - a.z), pitch: Math.atan2(yb - ya, length), length: length + 0.15 });
      });
    }
    return list;
  }

  private placeArrows() {
    const list: Arrow[] = [], bend = (i: number) => { const a = this.trackPose(i - 13).yaw, b = this.trackPose(i + 13).yaw; return Math.atan2(Math.sin(b - a), Math.cos(b - a)); };
    for (let i = 0; i < TRACK_POINTS;) {
      const here = bend(i);
      if (Math.abs(here) < 0.85 || Math.abs(here) < Math.abs(bend(i + 2)) || this.nearBridge(i, 12)) { i += 2; continue; }
      const turn = here > 0 ? 1 : -1; // more yaw is a turn to the left, so the boards stand on the right
      for (const k of [-7, 0, 7]) {
        const p = this.trackPose(i + k, -turn * 9.6);
        if (this.roadDistanceAt(p.x, p.z) < 8 || (this.shortcuts.length && this.pathDistanceAt(p.x, p.z) < PATH_HALF_WIDTH + 2) || this.waterLevelAt(p.x, p.z) !== null) continue;
        list.push({ x: p.x, y: this.groundAt(p.x, p.z), z: p.z, yaw: p.yaw + turn * 0.35, turn });
      }
      i += 34;
    }
    return list;
  }

  private placeObstacles() {
    const random = createRandom(900 + this.def.seed);
    const list: Obstacle[] = [];
    const near = (a: number, b: number) => Math.min(Math.abs(a - b), TRACK_POINTS - Math.abs(a - b));
    for (let tries = 0; tries < 600 && list.length < this.def.obstacles; tries++) {
      const index = Math.floor(random() * TRACK_POINTS);
      const roll = random(), side = random() < 0.5 ? -1 : 1, spread = random(), size = random();
      if (near(index, 0) < 45) continue; // keep the start grid clear
      if (this.gates.some((g) => near(g.index, index) < 14)) continue;
      if (this.fords.some((f) => near(f, index) < 22) || this.nearBridge(index, 16)) continue;
      if (this.jumps.some((j) => near(j.index, index) < 34) || this.shortcuts.some((c) => near(c.from, index) < 14 || near(c.to, index) < 14)) continue;
      if (list.some((o) => near(o.index, index) < 26)) continue;
      const kind: ObstacleKind = roll < 0.3 ? 'log' : roll < 0.62 ? 'boulder' : roll < 0.8 ? 'ramp' : 'tyres';
      // Ramps need a straight, level road.
      const here = this.trackPose(index), ahead = this.trackPose(index + 22);
      const bend = Math.abs(Math.atan2(Math.sin(ahead.yaw - here.yaw), Math.cos(ahead.yaw - here.yaw)));
      if (kind === 'ramp' && bend > 0.2) continue;
      const offset = side * (kind === 'ramp' ? lerp(1.5, 3, spread) : lerp(2.6, 4.6, spread));
      const x = here.x + Math.cos(here.yaw) * offset, z = here.z - Math.sin(here.yaw) * offset;
      const rise = this.heightAt(x + Math.sin(here.yaw) * 2, z + Math.cos(here.yaw) * 2)
        - this.heightAt(x - Math.sin(here.yaw) * 2, z - Math.cos(here.yaw) * 2);
      list.push({ kind, index, x, z, y: this.heightAt(x, z), yaw: here.yaw, pitch: Math.atan2(rise, 4), size: lerp(0.7, 1.25, size) });
    }
    return list;
  }

  // ---------- Questions the game asks ----------
  nearestIndex(x: number, z: number) {
    let best = Infinity, index = 0;
    const { points } = this;
    for (let i = 0; i < points.length; i++) {
      const d = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
      if (d < best) { best = d; index = i; }
    }
    return index;
  }

  // Uses the same two triangles per square as the physics heightfield.
  private sample(grid: Float32Array, x: number, z: number) {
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

  /** The land itself, also below bridges. */
  groundAt(x: number, z: number) { return this.sample(this.heights, x, z); }
  /** The height of a bridge deck, or null beside and away from bridges. */
  deckAt(x: number, z: number): number | null {
    const { points } = this, n = points.length, wrap = (i: number) => ((i % n) + n) % n;
    for (const { from, to } of this.bridges) {
      const m = points[wrap(Math.round((from + to) / 2))], reach = ((to - from) / 2 + DECK_LAP + 2) * (this.length / n) + DECK_HALF;
      if ((m.x - x) ** 2 + (m.z - z) ** 2 > reach * reach) continue;
      let best = Infinity, k = from;
      for (let i = from - DECK_LAP; i <= to + DECK_LAP; i++) { const p = points[wrap(i)], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; k = i; } }
      if (k === from - DECK_LAP || k === to + DECK_LAP || best > DECK_HALF ** 2) continue;
      // Between this point and its neighbour
      const a = points[wrap(k)], b = points[wrap(k + 1)], c = points[wrap(k - 1)], along = ((x - a.x) * (b.x - c.x) + (z - a.z) * (b.z - c.z)) / ((b.x - c.x) ** 2 + (b.z - c.z) ** 2) * 2;
      return a.y + (along > 0 ? (b.y - a.y) * Math.min(along, 1) : (a.y - c.y) * Math.max(along, -1)) + 0.06;
    }
    return null;
  }
  /** What a vehicle stands on here: a bridge if there is one, otherwise the land. */
  heightAt(x: number, z: number) { return this.deckAt(x, z) ?? this.groundAt(x, z); }
  /** Left edge, right edge and height of a deck, at each track point along it. The ends dip into the ground. */
  deckLine({ from, to }: Bridge, half = DECK_HALF) {
    const n = TRACK_POINTS, list: { x: number; y: number; z: number; nx: number; nz: number; left: [number, number]; right: [number, number] }[] = [];
    for (let i = from - DECK_LAP; i <= to + DECK_LAP; i++) {
      const p = this.points[((i % n) + n) % n], a = this.points[(((i - 1) % n) + n) % n], b = this.points[(((i + 1) % n) + n) % n], l = Math.hypot(b.x - a.x, b.z - a.z), nx = (b.z - a.z) / l, nz = -(b.x - a.x) / l;
      const end = i === from - DECK_LAP || i === to + DECK_LAP;
      list.push({ x: p.x, y: p.y + (end ? -0.25 : 0.06), z: p.z, nx, nz, left: [p.x + nx * half, p.z + nz * half], right: [p.x - nx * half, p.z - nz * half] });
    }
    return list;
  }
  roadDistanceAt(x: number, z: number) { return this.sample(this.roadDistance, x, z); }

  slopeAt(x: number, z: number) {
    return Math.hypot(
      this.heightAt(x + 1.5, z) - this.heightAt(x - 1.5, z),
      this.heightAt(x, z + 1.5) - this.heightAt(x, z - 1.5),
    ) / 3;
  }

  riverDistanceAt(x: number, z: number) { return this.nearestRiver(x, z).distance; }

  /** Height of the water surface, or null away from the river. */
  waterLevelAt(x: number, z: number) {
    if (this.bridges.length && this.deckAt(x, z) !== null) return null; // high and dry
    if (this.def.sea) return this.seaAt(x, z) > -14 && this.groundAt(x, z) < this.def.sea.level ? this.def.sea.level : null;
    if (!this.river) return null;
    const { distance, level } = this.nearestRiver(x, z);
    return distance < this.river.half + 2.5 ? level : null;
  }

  /** True on the deep mud sections of the road. */
  inBog(x: number, z: number) {
    if (this.roadDistanceAt(x, z) > ROAD_HALF_WIDTH || this.deckAt(x, z) !== null) return false;
    const t = this.nearestIndex(x, z) / TRACK_POINTS;
    return this.def.bogs.some(([a, b]) => t >= a && t <= b);
  }

  /** A position and direction on the track, used for the grid, resets and checkpoints. */
  trackPose(index: number, offset = 0): Pose {
    const { points } = this, n = points.length;
    const i = ((Math.round(index) % n) + n) % n;
    const a = points[i], b = points[(i + 3) % n];
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const x = a.x + Math.cos(yaw) * offset, z = a.z - Math.sin(yaw) * offset;
    return { x, y: this.heightAt(x, z), z, yaw };
  }

  /** Starting place 0 to 9: two columns, behind the line. */
  gridPose(slot: number): Pose {
    const metres = this.length / TRACK_POINTS;
    return this.trackPose(-Math.round((7 + Math.floor(slot / 2) * 7 + (slot % 2) * 2.5) / metres), slot % 2 ? -2.6 : 2.6);
  }

  /** A clear spot on the road at or before this index. */
  resetPose(index: number, notBefore = index - 40): Pose {
    for (let i = index; i > notBefore; i -= 3) {
      const p = this.trackPose(i);
      const blocked = this.obstacles.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 5.5);
      const onJump = this.jumps.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < 8);
      if (!blocked && !onJump && this.waterLevelAt(p.x, p.z) === null) return p;
    }
    return this.trackPose(notBefore + 1);
  }
}

const cache = new Map<TrackId, World>();
/** Worlds take a moment to build, so each is built once. */
export function getWorld(id: TrackId): World {
  let world = cache.get(id);
  if (!world) cache.set(id, (world = new World(trackDef(id))));
  return world;
}
