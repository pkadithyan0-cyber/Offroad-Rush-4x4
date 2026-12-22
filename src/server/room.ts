// One room: the lobby, the race and its result. The browser only sends its own movement.
// Everything that decides the race (checkpoints, laps, times, positions) is worked out here.
import { randomUUID } from 'node:crypto';
import {
  MIN_PLAYERS, QUALIFY, type Motion, type PlayerFrame, type RaceResult, type Reply, type RoomMode, type RoomPhase,
  type RoomSettings, type RoomState, type ServerEvents,
} from '@/shared/protocol';
import { RaceTracker } from '@/shared/race';
import { vehicleDef, type Loadout } from '@/shared/vehicles';
import { getWorld, WORLD_SIZE, type Pose, type World } from '@/shared/world';
import type { FinishedRace } from './results';

const COUNTDOWN = 4000;
const LOAD_LIMIT = 40_000; // start without players who are still loading after this
const RACE_LIMIT = 20 * 60_000;
export const RECONNECT_LIMIT = 20_000;
const RESET_WAIT = 1500;
/** A 4x4 can briefly pass its top speed downhill, but not keep it up. */
const PACE_MARGIN = 1.12;
const STALL_SECONDS = 5; // a slow connection may deliver this much driving in one go

interface Run {
  tracker: RaceTracker; motion: Motion; epoch: number; at: number;
  budget: number; resets: number; nextReset: number; topSpeed: number; speed: number; distance: number;
}
interface Member {
  id: number; name: string; loadout: Loadout; ready: boolean; loaded: boolean; slot: number;
  /** When the connection was lost, or null while connected. */
  lostAt: number | null;
  run: Run | null;
}
interface Left { id: number; name: string; loadout: Loadout; run: Run }

export interface RoomHost {
  send<K extends keyof ServerEvents>(playerId: number, event: K, ...args: Parameters<ServerEvents[K]>): void;
  save(race: FinishedRace): void;
}

const fail = (error: string): Reply<never> => ({ ok: false, error });
const OK: Reply = { ok: true };

/** Checks that a message really is a possible movement. */
export function parseMotion(value: unknown): Motion | null {
  if (!Array.isArray(value) || value.length !== 9 || !value.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [, , , a, b, c, d, steer] = value as Motion;
  if (Math.abs(Math.hypot(a, b, c, d) - 1) > 0.05 || Math.abs(steer) > 1) return null;
  return value as Motion;
}
const motionAt = (p: Pose): Motion => [p.x, p.y + 1.15, p.z, 0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2), 0, 0];

export class Room {
  phase: RoomPhase = 'lobby';
  hostId = 0;
  readonly members = new Map<number, Member>();
  private left: Left[] = [];
  private raceId: string | null = null;
  startAt: number | null = null;
  private loadBy = 0;
  private results: RaceResult[] | null = null;

  constructor(readonly code: string, readonly mode: RoomMode, public settings: RoomSettings, private readonly host: RoomHost) {}

  private get world(): World { return getWorld(this.settings.track); }
  get racing() { return this.phase === 'loading' || this.phase === 'countdown' || this.phase === 'racing'; }

  state(): RoomState {
    return {
      code: this.code, mode: this.mode, phase: this.phase, hostId: this.hostId, settings: this.settings,
      raceId: this.raceId, startAt: this.startAt, results: this.results,
      players: [...this.members.values()].map((m) => ({ id: m.id, name: m.name, loadout: m.loadout, ready: m.ready, connected: m.lostAt === null, loaded: m.loaded, slot: m.slot })),
    };
  }
  private publish() {
    const state = this.state();
    for (const id of this.members.keys()) this.host.send(id, 'room:state', state);
  }

  // ---------- Lobby ----------
  join(player: { id: number; username: string; loadout: Loadout }): Reply {
    if (this.members.has(player.id)) { this.reconnect(player.id); return OK; }
    if (this.mode === 'solo' && this.members.size) return fail('That is a solo race.');
    if (this.racing) return fail('That race has already started. Try again when it ends.');
    if (this.members.size >= this.settings.maxPlayers) return fail('That room is full.');
    const used = new Set([...this.members.values()].map((m) => m.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    this.members.set(player.id, { id: player.id, name: player.username, loadout: player.loadout, ready: false, loaded: false, slot, lostAt: null, run: null });
    this.hostId ||= player.id;
    this.publish();
    return OK;
  }

  leave(id: number) {
    const m = this.members.get(id);
    if (!m) return;
    if (this.racing && m.run) this.left.push({ id, name: m.name, loadout: m.loadout, run: m.run });
    this.members.delete(id);
    if (this.hostId === id) this.hostId = ([...this.members.values()].find((x) => x.lostAt === null) ?? this.members.values().next().value)?.id ?? 0;
    this.publish();
    this.tick(Date.now());
  }

  lost(id: number) {
    const m = this.members.get(id);
    if (!m) return;
    m.lostAt = Date.now();
    if (!this.racing) m.ready = false;
    this.publish();
  }
  reconnect(id: number) {
    const m = this.members.get(id);
    if (!m) return;
    m.lostAt = null;
    this.publish();
  }

  setReady(id: number, ready: unknown): Reply {
    const m = this.members.get(id);
    if (!m || typeof ready !== 'boolean') return fail('That did not work.');
    if (this.racing) return fail('The race has already started.');
    m.ready = ready;
    this.publish();
    return OK;
  }
  setLoadout(id: number, loadout: Loadout): Reply {
    const m = this.members.get(id);
    if (!m) return fail('You are not in this room.');
    if (this.racing) return fail('You cannot change vehicle during a race.');
    m.loadout = loadout;
    this.publish();
    return OK;
  }
  setName(id: number, name: string) {
    const m = this.members.get(id);
    if (m) { m.name = name; this.publish(); }
  }
  setSettings(id: number, settings: RoomSettings): Reply {
    if (id !== this.hostId) return fail('Only the host can change this.');
    if (this.racing) return fail('The race has already started.');
    if (settings.maxPlayers < this.members.size) return fail('More players than that are already here.');
    this.settings = settings;
    for (const m of this.members.values()) if (m.id !== this.hostId) m.ready = false; // they agreed to something else
    this.publish();
    return OK;
  }
  kick(by: number, id: unknown): Reply {
    if (by !== this.hostId) return fail('Only the host can remove players.');
    if (this.racing) return fail('You cannot remove players during a race.');
    if (typeof id !== 'number' || id === by || !this.members.has(id)) return fail('That player is not here.');
    this.leave(id);
    this.host.send(id, 'room:removed', 'The host removed you from the room.');
    return OK;
  }

  /** Back to the lobby after a race. In solo mode the next race starts at once, also halfway through one. */
  again(id: number): Reply {
    if (this.racing && this.mode !== 'solo') return fail('The race is still going.');
    if (this.phase !== 'lobby') {
      this.phase = 'lobby';
      this.results = null;
      this.raceId = this.startAt = null;
      for (const m of this.members.values()) { m.ready = false; m.run = null; }
    }
    if (this.mode === 'solo') return this.start(id);
    this.publish();
    return OK;
  }

  // ---------- Race ----------
  start(id: number): Reply {
    if (id !== this.hostId) return fail('Only the host can start the race.');
    if (this.phase !== 'lobby') return fail('The race has already started.');
    const players = [...this.members.values()];
    if (this.mode === 'multi') {
      if (players.length < MIN_PLAYERS) return fail('You need at least 2 players.');
      if (players.some((p) => p.id !== id && !p.ready)) return fail('Not everyone is ready yet.');
    }
    this.phase = 'loading';
    this.raceId = randomUUID();
    this.left = [];
    this.results = null;
    this.startAt = null;
    this.loadBy = Date.now() + LOAD_LIMIT;
    players.forEach((m, slot) => {
      Object.assign(m, { slot, loaded: false });
      m.run = {
        tracker: new RaceTracker(this.world, this.settings.laps), motion: motionAt(this.world.gridPose(slot)),
        epoch: 0, at: 0, budget: 0, resets: 0, nextReset: 0, topSpeed: 0, speed: 0, distance: 0,
      };
    });
    this.publish();
    return OK;
  }

  loaded(id: number, raceId: unknown) {
    const m = this.members.get(id);
    if (!m || raceId !== this.raceId || m.loaded) return;
    m.loaded = true;
    this.publish();
    this.tick(Date.now());
  }

  move(id: number, data: unknown, now = Date.now()) {
    const run = this.members.get(id)?.run;
    if (!run || this.phase !== 'racing' || !data || typeof data !== 'object') return;
    const { epoch, motion: raw } = data as { epoch: unknown; motion: unknown };
    if (epoch !== run.epoch) return; // sent before the latest reset
    const next = parseMotion(raw);
    if (!next) return;

    const { world } = this, { tuning } = vehicleDef(this.members.get(id)!.loadout.vehicle);
    const from = (run.at - this.startAt!) / 1000, dt = Math.max(0, (now - run.at) / 1000);
    run.at = now;
    // Each player may cover only as much ground as their vehicle can in the time that has passed.
    run.budget = Math.min(run.budget + dt * tuning.topSpeed * PACE_MARGIN, tuning.topSpeed * STALL_SECONDS);
    const [x, y, z] = next, [px, , pz] = run.motion;
    const moved = Math.hypot(x - px, z - pz);
    const height = y - world.heightAt(x, z), limit = WORLD_SIZE / 2 - 4;
    if (moved > run.budget + 1 || height < -2.5 || height > 16 || Math.abs(x) > limit || Math.abs(z) > limit) {
      this.sendBack(id, run);
      return;
    }
    run.budget -= moved;
    const done = run.tracker.finished; // still shown to the others, but no longer counted
    if (!done) run.distance += moved;
    if (!done && dt > 0.02) {
      run.speed += (Math.min(moved / dt, tuning.topSpeed * 1.4) - run.speed) * Math.min(1, dt * 4);
      run.topSpeed = Math.max(run.topSpeed, run.speed);
    }
    run.tracker.move(px, pz, x, z, from, from + dt);
    run.motion = next;
    // A tracker finishes only once, so nobody can be counted twice. The third finisher ends the race
    // here, before the server reads another movement, so a fourth can never slip in.
    if (run.tracker.finished && !done) this.tick(now);
  }

  private sendBack(id: number, run: Run) {
    const [x, , z, , qy, , qw] = run.motion;
    run.epoch++;
    run.motion[1] = this.world.heightAt(x, z) + 1.15;
    this.host.send(id, 'race:correct', { pose: { x, y: this.world.heightAt(x, z), z, yaw: 2 * Math.atan2(qy, qw) }, epoch: run.epoch });
  }

  reset(id: number, now = Date.now()): Reply<{ pose: Pose; epoch: number }> {
    const run = this.members.get(id)?.run;
    if (!run || this.phase !== 'racing' || run.tracker.finished) return fail('You can reset once the race has started.');
    if (now < run.nextReset) return fail('Wait a moment before the next reset.');
    const pose = this.world.resetPose(run.tracker.resetIndex(run.motion[0], run.motion[2]));
    run.nextReset = now + RESET_WAIT;
    run.resets++;
    run.epoch++;
    run.motion = motionAt(pose);
    run.at = now;
    run.speed = 0;
    return { ok: true, pose, epoch: run.epoch };
  }

  /** Runs 20 times a second. Handles everything that depends on time. */
  tick(now: number) {
    for (const m of [...this.members.values()]) {
      if (m.lostAt !== null && now - m.lostAt > RECONNECT_LIMIT) { m.lostAt = null; this.leave(m.id); return; }
    }
    if (this.phase === 'loading') {
      const waiting = [...this.members.values()].some((m) => !m.loaded);
      if (this.members.size && (!waiting || now > this.loadBy)) {
        this.phase = 'countdown';
        this.startAt = now + COUNTDOWN;
        this.publish();
      }
    } else if (this.phase === 'countdown' && now >= this.startAt!) {
      this.phase = 'racing';
      for (const m of this.members.values()) if (m.run) Object.assign(m.run, { at: this.startAt, budget: 0 });
      this.publish();
    } else if (this.phase === 'racing') {
      const runs = [...this.members.values()].flatMap((m) => m.run ?? []);
      // Somebody who finished and then left still holds their place.
      const finished = [...runs, ...this.left.map((l) => l.run)].filter((r) => r.tracker.finished).length;
      if (finished >= QUALIFY || runs.every((r) => r.tracker.finished) || now > this.startAt! + RACE_LIMIT) this.finish(now);
    }
  }

  frames(): PlayerFrame[] {
    const list: PlayerFrame[] = [];
    for (const { id, run } of this.members.values()) {
      if (run) list.push([id, run.motion, run.tracker.progress(run.motion[0], run.motion[2]), run.tracker.finishTime, run.epoch]);
    }
    return list;
  }

  private finish(now: number) {
    const runs = [...[...this.members.values()].filter((m) => m.run).map((m) => ({ ...m, run: m.run!, gone: false })), ...this.left.map((l) => ({ ...l, gone: true }))];
    const progress = (r: Run) => r.tracker.progress(r.motion[0], r.motion[2]);
    runs.sort((a, b) => (a.run.tracker.finishTime ?? Infinity) - (b.run.tracker.finishTime ?? Infinity) || progress(b.run) - progress(a.run));
    this.results = runs.map(({ id, name, loadout, run, gone }, i): RaceResult => {
      const time = run.tracker.finishTime;
      const driven = time ?? Math.max(1, (run.at - this.startAt!) / 1000);
      return {
        id, name, vehicle: loadout.vehicle, position: i + 1, time, bestLap: run.tracker.bestLap, resets: run.resets,
        topSpeed: run.topSpeed, averageSpeed: run.distance / driven, out: time !== null ? null : gone ? 'left' : 'time',
      };
    });
    this.phase = 'results';
    // Solo races only count when they are completed.
    if (this.results.length && (this.mode === 'multi' || this.results[0].time !== null)) {
      this.host.save({
        id: this.raceId!, track: this.settings.track, laps: this.settings.laps, mode: this.mode, code: this.code,
        startedAt: this.startAt!, endedAt: now, results: this.results,
      });
    }
    this.publish();
  }
}
