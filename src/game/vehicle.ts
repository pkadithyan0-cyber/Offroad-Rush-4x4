// 4x4 physics, using Rapier's ray-cast vehicle controller. Each wheel has its own
// spring, damper and tyre grip, and pushes on one rigid body.
import RAPIER from '@dimforge/rapier3d-compat';
import { STEP, WHEEL_RAYS } from './physics';
import { clamp, lerp } from '@/shared/noise';
import { ROAD_HALF_WIDTH, type Pose, type World } from '@/shared/world';
import type { Shape } from '@/shared/shapes';
import { gearAt, type VehicleDef } from '@/shared/vehicles';

export interface DriveInput { forward: boolean; reverse: boolean; left: boolean; right: boolean; brake: boolean; drift: boolean }
export const noInput = (): DriveInput => ({ forward: false, reverse: false, left: false, right: false, brake: false, drift: false });
export type Surface = 'road' | 'grass' | 'sand' | 'rock' | 'bog' | 'water';

/** Height of the wheel mounts in the body, and how far the springs push the wheels down at rest. */
export const MOUNT_Y = -0.05;
const REST = 0.33;
/** Height of the body's origin above the ground when standing still. */
export const rideHeight = (shape: Shape) => shape.radius + REST - MOUNT_Y;
/** The vehicle faces +Z. Left is +X. Order: front left, front right, rear left, rear right. */
export const wheelMounts = ({ front, rear, wheelbase }: Shape) => [
  { x: front, y: MOUNT_Y, z: wheelbase / 2 }, { x: -front, y: MOUNT_Y, z: wheelbase / 2 },
  { x: rear, y: MOUNT_Y, z: -wheelbase / 2 }, { x: -rear, y: MOUNT_Y, z: -wheelbase / 2 },
];
/** Two solid boxes: the lower body and the cabin. */
export function bodyBoxes(shape: Shape): { size: [number, number, number]; at: [number, number, number] }[] {
  const half = Math.min(0.98, Math.max(shape.front, 0.8)), front = Math.min(shape.max[2], shape.wheelbase / 2 + 0.75), back = Math.max(shape.min[2], -shape.wheelbase / 2 - 0.85);
  const roof = Math.max(1, Math.min(shape.max[1], 2.3) - rideHeight(shape));
  return [
    { size: [half, 0.27, (front - back) / 2], at: [0, 0.12, (front + back) / 2] },
    { size: [Math.min(half, 0.8), (roof - 0.39) / 2, 0.85], at: [0, (roof + 0.39) / 2, -0.4] },
  ];
}

export class Vehicle {
  readonly body: RAPIER.RigidBody;
  private readonly controller: RAPIER.DynamicRayCastVehicleController;
  steer = 0;
  speed = 0;
  braking = false;
  teleported = false; // tells the renderer not to glide between two places
  surface: Surface = 'road';
  waterDepth = 0;
  grounded = false;
  /** Sideways speed in m/s: how much it is sliding. */
  slide = 0;
  readonly tuning; readonly shape; readonly mounts;
  readonly wheels: { length: number; spin: number; steer: number; contact: boolean }[];

  constructor(world: RAPIER.World, private readonly map: World, def: VehicleDef) {
    const { tuning, shape } = def, WHEELS = wheelMounts(shape);
    this.tuning = tuning;
    this.shape = shape;
    this.mounts = WHEELS;
    const heavy = tuning.mass / 1700;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setAngularDamping(0.35)
        .setAdditionalMassProperties(
          tuning.mass, { x: 0, y: -0.28, z: 0.02 }, { x: 2500 * heavy, y: 2800 * heavy, z: 950 * heavy }, { x: 0, y: 0, z: 0, w: 1 },
        ),
    );
    // Lower body and cabin. The weight is set above, so the shapes add none.
    for (const { size, at } of bodyBoxes(shape)) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(...size).setTranslation(...at).setDensity(0).setFriction(0.35), this.body);
    }

    const c = (this.controller = world.createVehicleController(this.body));
    WHEELS.forEach((w, i) => {
      c.addWheel(w, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, tuning.springRest, shape.radius);
      c.setWheelSuspensionStiffness(i, tuning.springStiffness);
      c.setWheelSuspensionCompression(i, 3.4);
      c.setWheelSuspensionRelaxation(i, 4.4);
      c.setWheelMaxSuspensionTravel(i, tuning.springTravel);
      c.setWheelMaxSuspensionForce(i, 45000 * heavy);
      c.setWheelSideFrictionStiffness(i, 0.9);
    });
    this.wheels = WHEELS.map(() => ({ length: tuning.springRest, spin: 0, steer: 0, contact: false }));
    this.place(map.trackPose(0));
  }

  place(p: Pose) {
    this.body.setTranslation({ x: p.x, y: p.y + rideHeight(this.shape) + 0.31, z: p.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steer = 0;
    this.teleported = true;
  }

  /** The vehicle's own up direction, vertical part: 1 is upright, -1 is on its roof. */
  uprightness() {
    const q = this.body.rotation();
    return 1 - 2 * (q.x * q.x + q.z * q.z);
  }

  /** -1 is reverse, 0 neutral, then 1 to 5. */
  get gear() { return gearAt(this.speed, this.tuning.topSpeed); }

  /** Forward speed in m/s. Negative when reversing. */
  private measureSpeed() {
    const q = this.body.rotation(), v = this.body.linvel();
    const fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    this.slide = v.x * fz - v.z * fx;
    return v.x * fx + v.y * fy + v.z * fz;
  }

  /** Run once per physics step. */
  update(input: DriveInput) {
    const { controller: c, body, tuning, map } = this;
    const speed = (this.speed = this.measureSpeed());
    const abs = Math.abs(speed);

    // Pedals. Asking for the opposite direction brakes first, then drives.
    const want = (input.forward ? 1 : 0) - (input.reverse ? 1 : 0);
    const changing = want !== 0 && want * speed < -0.8;
    this.braking = input.brake || changing;
    let force = 0;
    if (want && !this.braking) {
      const limit = want > 0 ? tuning.topSpeed : tuning.reverseSpeed;
      force = want * Math.min(tuning.engineForce, tuning.enginePower / Math.max(abs, 1)) * clamp((limit - abs) / 3, 0, 1);
    }

    // Rapier's brake value is an impulse (N·s) per wheel per step.
    const wheelBrake = (decel: number) => (decel * tuning.mass * STEP) / 4;
    let brake = 0;
    if (this.braking) brake = wheelBrake(tuning.brakeDecel);
    else if (!want) brake = wheelBrake(0.9 + 4.1 * Math.min(1, Math.max(0, (2.6 - abs) / 2))); // engine braking, growing at walking pace so that it stops and holds on hills

    // Steering is gentler at speed, and the wheel takes time to turn.
    const maxSteer = lerp(tuning.steerSlow, tuning.steerFast, clamp(abs / tuning.topSpeed, 0, 1) ** 0.6);
    const target = ((input.left ? 1 : 0) - (input.right ? 1 : 0)) * maxSteer;
    this.steer += clamp(target - this.steer, -2.4 * STEP, 2.4 * STEP);

    const p = body.translation();
    this.grounded = this.wheels.some((w) => w.contact);
    const water = map.waterLevelAt(p.x, p.z);
    this.waterDepth = water === null ? 0 : clamp(water - (p.y - rideHeight(this.shape)), 0, 2);
    const onRoad = map.roadDistanceAt(p.x, p.z) < ROAD_HALF_WIDTH + 1;
    this.surface = this.waterDepth > 0.12 ? 'water' : map.inBog(p.x, p.z) ? 'bog' : onRoad ? map.def.ground.road : map.def.ground.land;
    const grip = { road: tuning.gripMud, grass: tuning.gripGrass, sand: tuning.gripSand, rock: tuning.gripRock, bog: tuning.gripMud * 0.72, water: tuning.gripMud * 0.85 }[this.surface];
    // The handbrake locks the rear wheels and lets the tail slide out. A locked or spinning tyre holds less.
    const drifting = input.drift && abs > 4;
    const rear = drifting ? 0.52 : 1 - 0.1 * clamp(Math.abs(this.slide) / 6, 0, 1) * (want > 0 ? 1 : 0);

    for (let i = 0; i < 4; i++) {
      const back = i > 1;
      c.setWheelEngineForce(i, drifting && back ? force * 0.4 : force / 4);
      c.setWheelBrake(i, input.drift && back ? Math.max(brake, wheelBrake(3.2)) : brake);
      c.setWheelFrictionSlip(i, back ? grip * rear : grip);
      c.setWheelSideFrictionStiffness(i, back && drifting ? 0.45 : 0.9);
      if (i < 2) c.setWheelSteering(i, this.steer);
    }

    // Air drag, plus the pull of soft ground and water.
    const v = body.linvel();
    const total = Math.hypot(v.x, v.y, v.z);
    const soft = { road: 14, grass: 45, sand: 62 / (tuning.gripSand - 0.12), rock: 16, bog: 330 / tuning.wading, water: 14 }[this.surface];
    const wading = (this.waterDepth * 460) / tuning.wading;
    const drag = Math.min((0.9 * total + (this.grounded ? soft : 0) + wading) * STEP, tuning.mass * 0.2);
    body.applyImpulse({ x: -v.x * drag, y: -v.y * drag, z: -v.z * drag }, true);

    // Stability control: when the tail swings round faster than the wheels ask for, calm it. The drift button switches it off.
    if (this.grounded && !input.drift && abs > 5) {
      const w = body.angvel(), hold = (grip * 9.81) / abs;
      const asked = clamp((speed * Math.tan(this.steer)) / (this.mounts[0].z - this.mounts[2].z), -hold, hold), extra = w.y - asked;
      if (extra * w.y > 0) body.setAngvel({ x: w.x, y: w.y - extra * Math.min(1, 5 * STEP), z: w.z }, true);
    }

    c.updateVehicle(STEP, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, WHEEL_RAYS);
    this.wheels.forEach((w, i) => {
      w.length = c.wheelSuspensionLength(i) ?? tuning.springRest;
      w.spin = c.wheelRotation(i) ?? 0;
      w.steer = i < 2 ? this.steer : 0;
      w.contact = c.wheelIsInContact(i);
    });
  }
}
