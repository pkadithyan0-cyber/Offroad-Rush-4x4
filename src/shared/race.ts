// Race rules: checkpoints in order, laps and live progress. The server uses this to decide
// results. The browser runs the same code only to update its own HUD without delay.
import { GATES, GATE_HALF_WIDTH, TRACK_POINTS, type World } from './world';

export class RaceTracker {
  /** Gates passed so far. The first is the start line. */
  passed = 0;
  /** Seconds since the start for each time the line was crossed. */
  readonly lineTimes: number[] = [];
  finishTime: number | null = null;
  readonly total: number;

  constructor(private readonly world: World, readonly laps: number) {
    this.total = laps * GATES + 1;
  }

  get nextGate() { return this.world.gates[this.passed % GATES]; }
  get lap() { return Math.min(this.laps, Math.max(1, Math.ceil(this.passed / GATES))); }
  get finished() { return this.finishTime !== null; }

  get bestLap() {
    let best: number | null = null;
    for (let i = 1; i < this.lineTimes.length; i++) {
      const t = this.lineTimes[i] - (i === 1 ? 0 : this.lineTimes[i - 1]); // lap 1 counts from the green light
      if (best === null || t < best) best = t;
    }
    return best;
  }

  /** Checks a move from a to b, made between two race times. Returns true when a gate was passed. */
  move(ax: number, az: number, bx: number, bz: number, fromTime: number, toTime: number) {
    if (this.finished) return false;
    const g = this.nextGate;
    const before = (ax - g.x) * g.tx + (az - g.z) * g.tz;
    const after = (bx - g.x) * g.tx + (bz - g.z) * g.tz;
    if (before >= 0 || after < 0) return false;
    const f = before / (before - after);
    const x = ax + (bx - ax) * f - g.x, z = az + (bz - az) * f - g.z;
    if (Math.abs(x * g.tz - z * g.tx) > GATE_HALF_WIDTH) return false;
    const time = fromTime + (toTime - fromTime) * f;
    if (this.passed % GATES === 0) this.lineTimes.push(time);
    this.passed++;
    if (this.passed >= this.total) this.finishTime = time;
    return true;
  }

  /** Distance covered, in gates, with a fraction. Used to rank players during the race. */
  progress(x: number, z: number) {
    if (this.finished) return this.total;
    const g = this.nextGate;
    const gap = (g.index - this.world.nearestIndex(x, z) + TRACK_POINTS) % TRACK_POINTS;
    const step = TRACK_POINTS / GATES;
    return this.passed + (gap <= step ? 1 - gap / step : 0);
  }

  /** Nearest place on the road, but never ahead of the checkpoint that is still to be passed. */
  resetIndex(x: number, z: number) {
    const step = TRACK_POINTS / GATES;
    const next = this.nextGate.index;
    const gap = (next - this.world.nearestIndex(x, z) + TRACK_POINTS) % TRACK_POINTS;
    if (this.passed === 0) return next - Math.min(Math.max(gap, 5), 20);
    if (gap > step) return next - step + 2; // off the current section: back to the last gate
    return next - Math.max(gap, 4);
  }
}

export function formatTime(seconds: number | null | undefined) {
  if (seconds == null || !Number.isFinite(seconds)) return '–';
  const ms = Math.max(0, Math.round(seconds * 1000));
  const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}
export const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
