// Runs the driving: physics, checkpoints, other players, camera and sound.
import * as THREE from 'three';
import type { Motion, RoomPlayer, Snapshot } from '@/shared/protocol';
import { RaceTracker } from '@/shared/race';
import { scatterScenery } from '@/shared/scatter';
import { vehicleDef, type Loadout } from '@/shared/vehicles';
import { GATES, getWorld, type Pose, type World } from '@/shared/world';
import type { TrackId } from '@/shared/tracks';
import { GameAudio } from './audio';
import { Autopilot } from './autopilot';
import { FollowCamera, VIEWS, type CameraView } from './camera';
import { Effects } from './effects';
import { createVehicleModel, loadVehicle } from './models';
import { createPhysics, STEP } from './physics';
import type { Quality } from './quality';
import { RemoteVehicle } from './remote';
import { createScenery, loadScenery, type SceneryFiles } from './scenery';
import { createTrackside } from './trackside';
import { MOUNT_Y, noInput, Vehicle, type DriveInput } from './vehicle';

/** The connection to the server during a race. */
export interface RaceLink {
  playerId: number;
  slot: number;
  laps: number;
  players: RoomPlayer[];
  /** Server clock now, in ms. */
  now(): number;
  move(epoch: number, motion: Motion): void;
  reset(): Promise<{ pose: Pose; epoch: number } | null>;
}

/** What the race display needs, refreshed every frame. */
export interface Hud {
  speed: number; gear: number; drifting: boolean; stuck: boolean; wrongWay: boolean; missed: boolean; surface: Vehicle['surface'];
  lap: number; checkpoint: number; bestLap: number | null; finish: number | null;
  me: { x: number; z: number; yaw: number };
  others: { id: number; x: number; z: number }[];
}

export interface GameOptions {
  mode: 'race' | 'free' | 'demo';
  track: TrackId;
  loadout: Loadout;
  quality: Quality;
  view: CameraView;
  /** 0 to 1, or null for no sound at all. */
  volume: number | null;
  link?: RaceLink;
  onHud?(hud: Hud): void;
  onGate?(kind: 'gate' | 'lap' | 'finish'): void;
}

const snapshot = () => ({ position: new THREE.Vector3(), rotation: new THREE.Quaternion(), wheels: [0, 1, 2, 3].map(() => ({ length: 0, spin: 0, steer: 0 })) });
const forward = new THREE.Vector3();
const yawOf = (q: THREE.Quaternion) => {
  forward.set(0, 0, 1).applyQuaternion(q);
  return Math.atan2(forward.x, forward.z);
};

export class Game {
  input: DriveInput = noInput();
  /** The server has ended the race. */
  over = false;
  startAt: number | null = null;
  readonly world: World;
  readonly follow: FollowCamera;
  readonly vehicle: Vehicle;
  private readonly scenery;
  private readonly trackside;
  private readonly model;
  private readonly effects;
  private readonly audio: GameAudio | null;
  private readonly pilot: Autopilot | null;
  private readonly remotes = new Map<number, RemoteVehicle>();
  private readonly tracker: RaceTracker | null;
  private readonly still = noInput();
  private before = snapshot();
  private after = snapshot();
  private pending = 0;
  private time = 0;
  private steps = 0;
  private stuckTime = 0;
  private wrongTime = 0;
  private aheadTime = 0;
  private epoch = 0;
  private resetting = false;
  private lastTime = 0;
  private lastX = 0;
  private lastZ = 0;
  private lastCount = 4;
  private lastSpeed = 0;
  private lastFall = 0;
  private sinceHit = 0;
  private justPlaced = true;
  private readonly hud: Hud;

  static async create(renderer: THREE.WebGLRenderer, scene: THREE.Scene, options: GameOptions) {
    const world = getWorld(options.track), layout = scatterScenery(world);
    const [physics, scenery] = await Promise.all([
      createPhysics(world, layout), loadScenery(world, options.quality), loadVehicle(options.loadout.vehicle),
      ...(options.link?.players ?? []).map((p) => loadVehicle(p.loadout.vehicle, true)),
    ]);
    return new Game(renderer, scene, options, world, layout, physics, scenery);
  }

  private constructor(
    readonly renderer: THREE.WebGLRenderer, readonly scene: THREE.Scene, private readonly options: GameOptions,
    world: World, layout: ReturnType<typeof scatterScenery>, private readonly physics: Awaited<ReturnType<typeof createPhysics>>, files: SceneryFiles,
  ) {
    const { quality, link, loadout, mode } = options;
    this.world = world;
    this.vehicle = new Vehicle(physics, world, vehicleDef(loadout.vehicle));
    this.scenery = createScenery(scene, renderer, world, layout, quality, files);
    this.trackside = createTrackside(world);
    this.model = createVehicleModel(loadout);
    this.effects = new Effects(quality.particles);
    scene.add(this.trackside.group, this.model.group, this.effects.points);
    this.follow = new FollowCamera(world, this.vehicle.shape);
    this.follow.view = options.view;
    this.audio = options.volume === null ? null : new GameAudio(options.volume, world.def.theme, vehicleDef(loadout.vehicle));
    this.pilot = mode === 'demo' ? new Autopilot(world, this.vehicle, 0.72) : null;
    this.tracker = link ? new RaceTracker(world, link.laps) : null;
    this.trackside.setNext(link ? 0 : null);
    this.vehicle.place(link ? world.gridPose(link.slot) : world.trackPose(mode === 'demo' ? 60 : 0));
    for (const p of link?.players ?? []) {
      if (p.id === link!.playerId) continue;
      const remote = new RemoteVehicle(physics, world, p.name, p.loadout, quality.crowdShadows);
      const g = world.gridPose(p.slot);
      remote.push(0, [g.x, g.y + 0.9, g.z, 0, Math.sin(g.yaw / 2), 0, Math.cos(g.yaw / 2), 0, 0], 0);
      this.remotes.set(p.id, remote);
      scene.add(remote.model.group);
    }
    this.hud = {
      speed: 0, gear: 0, drifting: false, stuck: false, wrongWay: false, missed: false, surface: 'road', lap: 1, checkpoint: 0, bestLap: null, finish: null,
      me: { x: 0, z: 0, yaw: 0 }, others: [...this.remotes.keys()].map((id) => ({ id, x: 0, z: 0 })),
    };
    const p = this.vehicle.body.translation();
    this.lastX = p.x;
    this.lastZ = p.z;
    this.physicsStep();
  }

  setVolume(volume: number) { this.audio?.setVolume(volume); }
  nextView() {
    this.follow.view = VIEWS[(VIEWS.indexOf(this.follow.view) + 1) % VIEWS.length];
    this.follow.snap(this.after.position, yawOf(this.after.rotation));
    return this.follow.view;
  }

  // ---------- Server ----------
  onSnapshot({ t, players }: Snapshot) {
    for (const [id, motion, progress, finish, epoch] of players) {
      if (id !== this.options.link!.playerId) { this.remotes.get(id)?.push(t, motion, epoch); continue; }
      // The server's checkpoint count is the one that matters.
      const passed = Math.floor(progress + 1e-6), mine = this.tracker!;
      if (finish !== null) mine.finishTime = finish;
      else if (passed > mine.passed) mine.passed = passed;
      else if (passed < mine.passed) {
        this.aheadTime += 0.05;
        if (this.aheadTime > 1.5) { mine.passed = passed; mine.finishTime = null; this.aheadTime = 0; }
      } else this.aheadTime = 0;
      this.trackside.setNext(mine.finished ? null : mine.passed % GATES);
    }
    const here = new Set(players.map((p) => p[0]));
    for (const [id, remote] of this.remotes) {
      if (here.has(id)) continue;
      remote.dispose();
      this.remotes.delete(id);
      this.hud.others = this.hud.others.filter((o) => o.id !== id);
    }
  }
  place(pose: Pose, epoch: number) {
    this.epoch = epoch;
    this.vehicle.place(pose);
    this.lastX = pose.x;
    this.lastZ = pose.z;
    for (const r of this.remotes.values()) r.ghost = true;
  }
  /** Free driving: back to the starting line. */
  restart() { if (!this.options.link) this.place(this.world.trackPose(0), 0); }
  /** Puts the vehicle back on the road. In a race, the server chooses where. */
  async reset() {
    const { link } = this.options, p = this.vehicle.body.translation();
    if (!link) return this.place(this.world.resetPose(this.world.nearestIndex(p.x, p.z)), 0);
    if (this.resetting || this.over) return;
    this.resetting = true;
    const reply = await link.reset();
    this.resetting = false;
    if (reply) this.place(reply.pose, reply.epoch);
  }

  // ---------- Loop ----------
  private raceTime() { return this.startAt === null ? -Infinity : (this.options.link!.now() - this.startAt) / 1000; }

  private capture(s: ReturnType<typeof snapshot>) {
    s.position.copy(this.vehicle.body.translation());
    s.rotation.copy(this.vehicle.body.rotation());
    this.vehicle.wheels.forEach((w, i) => Object.assign(s.wheels[i], { length: w.length, spin: w.spin, steer: w.steer }));
  }

  private physicsStep() {
    const { vehicle, tracker, world } = this, { link } = this.options;
    [this.before, this.after] = [this.after, this.before];
    let input = this.input;
    if (this.pilot) {
      if (this.pilot.step(STEP)) void this.reset();
      input = this.pilot.input;
    } else if (tracker && (this.raceTime() < 0 || tracker.finished || this.over)) {
      input = this.still; // wait for the green light, and roll to a stop after the finish
      input.brake = true;
    }
    vehicle.update(input);
    this.physics.step();
    this.capture(this.after);
    const p = this.after.position;
    if (p.y < world.heightAt(p.x, p.z) - 4) void this.reset(); // safety net if it ever gets under the ground
    if (vehicle.teleported) {
      vehicle.teleported = false;
      this.justPlaced = true;
      this.capture(this.after);
      this.capture(this.before);
      this.follow.snap(this.after.position, yawOf(this.after.rotation));
    }
    this.stuckTime = vehicle.uprightness() < 0.35 || (input.forward && Math.abs(vehicle.speed) < 0.6) ? this.stuckTime + STEP : 0;

    if (tracker && link) {
      const now = this.raceTime();
      if (now >= 0 && !tracker.finished && !this.over) {
        const lap = tracker.lineTimes.length;
        if (tracker.move(this.lastX, this.lastZ, p.x, p.z, Math.max(0, this.lastTime), now)) {
          this.trackside.setNext(tracker.finished ? null : tracker.passed % GATES);
          const kind = tracker.finished ? 'finish' : tracker.lineTimes.length > lap && lap > 0 ? 'lap' : 'gate';
          if (tracker.passed > 1) {
            this.audio?.beep(kind === 'gate' ? 880 : 1180, kind === 'gate' ? 0.18 : 0.5);
            this.options.onGate?.(kind);
          }
        }
      }
      this.lastTime = now;
      this.lastX = p.x;
      this.lastZ = p.z;
      if (++this.steps % 3 === 0 && now >= 0) {
        const { x, y, z } = p, q = this.after.rotation, r = (v: number, k: number) => Math.round(v * k) / k;
        link.move(this.epoch, [r(x, 1000), r(y, 1000), r(z, 1000), r(q.x, 1e5), r(q.y, 1e5), r(q.z, 1e5), r(q.w, 1e5), r(vehicle.steer, 1000), vehicle.braking ? 1 : 0]);
      }
      // Pointing against the road
      const road = world.trackPose(world.nearestIndex(p.x, p.z)), v = vehicle.body.linvel();
      this.wrongTime = !tracker.finished && v.x * Math.sin(road.yaw) + v.z * Math.cos(road.yaw) < -3 ? this.wrongTime + STEP : 0;
    }
  }

  /** Call once per drawn frame. */
  frame(delta: number, width: number, height: number) {
    const dt = Math.min(Math.max(delta, 0), 0.1); // after a pause, carry on from where we were
    this.time += dt;
    this.pending += dt;
    const { link } = this.options;
    if (link) for (const r of this.remotes.values()) r.update(link.now(), dt, this.after.position);
    while (this.pending >= STEP) {
      this.physicsStep();
      this.pending -= STEP;
    }
    this.countdown();

    // Physics runs at a fixed 60 steps per second. Drawing blends between the last two
    // steps, so movement is smooth on 60, 90, 120 or 144 Hz screens.
    const t = this.pending / STEP, { model, before, after, vehicle, follow } = this, { lerp } = THREE.MathUtils;
    model.group.position.lerpVectors(before.position, after.position, t);
    model.group.quaternion.slerpQuaternions(before.rotation, after.rotation, t);
    model.wheels.forEach(({ holder, spinner }, i) => {
      const a = before.wheels[i], b = after.wheels[i];
      holder.position.y = MOUNT_Y - lerp(a.length, b.length, t);
      holder.rotation.y = lerp(a.steer, b.steer, t);
      spinner.rotation.x = lerp(a.spin, b.spin, t);
    });
    const v = vehicle.body.linvel(), cruise = Math.abs(vehicle.speed);
    // Sideways force on the driver, and braking or accelerating
    const push = (vehicle.speed * vehicle.body.angvel().y) / 26, surge = (vehicle.speed - this.lastSpeed) / Math.max(dt, 0.004) / 60;
    // A sudden loss of speed, or a hard landing
    const fall = v.y - this.lastFall, knock = Math.max(Math.abs(this.lastSpeed) - cruise - 14 * dt, fall - 14 * dt);
    this.lastFall = v.y;
    this.sinceHit += dt;
    if (knock > 2.2 && this.sinceHit > 0.25 && !this.justPlaced) { this.audio?.hit(knock); this.sinceHit = 0; }
    this.justPlaced = false;
    this.lastSpeed = vehicle.speed;
    model.animate(lerp(before.wheels[0].steer, after.wheels[0].steer, t), push, -surge + Math.min(0.05, Math.abs(v.y) * 0.02), dt);
    model.setBrakeLights(vehicle.braking);
    this.spray(dt);

    const inside = !this.pilot && follow.view === 'cockpit';
    model.driver.hideHead(inside);
    const { camera } = follow, { position, quaternion } = model.group, yaw = yawOf(quaternion);
    if (camera.aspect !== width / height) { camera.aspect = width / height; camera.updateProjectionMatrix(); }
    if (this.pilot) follow.circle(position, dt);
    else if (inside) { model.group.updateMatrixWorld(true); follow.cockpit(model.driver.head, position, quaternion, after.wheels[0].steer, cruise, dt); }
    else if (follow.view === 'bonnet') follow.ride(position, quaternion, Math.abs(vehicle.speed), dt);
    else follow.update(position, yaw, Math.abs(vehicle.speed), dt);
    this.scenery.update(position, camera, this.time);
    this.effects.setHeight(height * this.renderer.getPixelRatio());
    this.effects.update(dt);
    this.audio?.update({ speed: vehicle.speed, gear: vehicle.gear, throttle: this.input.forward || this.input.reverse, surface: vehicle.surface, grounded: vehicle.grounded, slide: Math.abs(vehicle.slide), river: this.world.def.sea ? -this.world.seaAt(position.x, position.z) - 8 : this.world.river ? this.world.riverDistanceAt(position.x, position.z) - this.world.river.half : 99, inside }, dt);
    this.renderer.render(this.scene, camera);
    if (this.options.onHud) this.updateHud(yaw);
  }

  private countdown() {
    if (this.startAt === null || this.lastCount < 0) return;
    const left = Math.ceil(-this.raceTime());
    if (left >= this.lastCount) return;
    this.lastCount = left <= 0 ? -1 : left;
    if (left <= 3) this.audio?.beep(left <= 0 ? 1050 : 525, left <= 0 ? 0.6 : 0.18);
  }

  private spray(dt: number) {
    const { vehicle, model } = this, speed = Math.abs(vehicle.speed) + Math.abs(vehicle.slide) * 1.5;
    if (speed < 2) return;
    const v = vehicle.body.linvel(), wet = vehicle.surface === 'water';
    this.effects.drive(vehicle.surface, dt * speed, v.x, v.z, (at, out) => {
      const i = Math.floor(Math.random() * 4);
      if (!vehicle.wheels[i].contact) return false;
      const { x } = at.copy(model.wheels[i].holder.position);
      at.applyQuaternion(model.group.quaternion).add(model.group.position);
      at.y += (wet ? vehicle.waterDepth : 0) - vehicle.shape.radius;
      out.set(Math.sign(x), 0, 0).applyQuaternion(model.group.quaternion);
      return true;
    });
  }

  private updateHud(yaw: number) {
    const { hud, tracker, after } = this;
    hud.speed = Math.abs(this.vehicle.speed);
    hud.surface = this.vehicle.surface;
    hud.gear = this.vehicle.gear;
    hud.drifting = this.vehicle.grounded && Math.abs(this.vehicle.slide) > 3.2 && hud.speed > 6;
    hud.stuck = this.stuckTime > 1.5;
    hud.me.x = after.position.x;
    hud.me.z = after.position.z;
    hud.me.yaw = yaw;
    for (const o of hud.others) {
      const r = this.remotes.get(o.id);
      if (r) { o.x = r.position.x; o.z = r.position.z; }
    }
    if (tracker) {
      hud.wrongWay = this.wrongTime > 1;
      hud.lap = tracker.lap;
      hud.checkpoint = tracker.passed ? (tracker.passed - 1) % GATES : 0;
      hud.bestLap = tracker.bestLap;
      hud.finish = tracker.finishTime;
      // Beyond the gate without having driven through it
      const g = tracker.nextGate, past = (after.position.x - g.x) * g.tx + (after.position.z - g.z) * g.tz;
      const near = Math.hypot(after.position.x - g.x, after.position.z - g.z) < 45;
      hud.missed = !tracker.finished && tracker.passed > 0 && near && past > 2;
    }
    this.options.onHud!(hud);
  }

  dispose() {
    this.audio?.dispose();
    this.physics.free();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Sprite)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as THREE.Material[]) {
        (m as THREE.MeshStandardMaterial).map?.dispose?.();
        m.dispose();
      }
    });
    this.scene.clear();
  }
}
