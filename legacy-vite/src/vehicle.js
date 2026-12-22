// Jeep physics, using Rapier's ray-cast vehicle controller. Each wheel has its own
// spring, damper and tyre grip, and pushes on one 1700 kg rigid body.
import RAPIER from '@dimforge/rapier3d-compat';
import { STEP, WHEEL_RAYS } from './physics.js';
import { clamp, lerp } from './noise.js';
import { roadDistanceAt, ROAD_HALF_WIDTH, nearestTrackIndex, trackPose } from './world.js';

// Tune the feel of the jeep here.
export const TUNING = {
  mass: 1700, // kg
  engineForce: 11500, // N, all four wheels together at low speed
  enginePower: 135000, // W, limits the force as speed rises
  topSpeed: 29, // m/s (about 104 km/h)
  reverseSpeed: 9, // m/s
  brakeDecel: 8.5, // m/s²
  steerSlow: 0.56, // radians of front wheel angle when slow
  steerFast: 0.1, // and at top speed
  springStiffness: 27,
  springRest: 0.45, // m
  springTravel: 0.34, // m
  gripMud: 1.45,
  gripGrass: 1.15,
};

export const WHEEL_RADIUS = 0.46;
// The jeep faces +Z. Left is +X. Order: front left, front right, rear left, rear right.
export const WHEELS = [
  { x: 0.84, y: -0.05, z: 1.28 }, { x: -0.84, y: -0.05, z: 1.28 },
  { x: 0.84, y: -0.05, z: -1.24 }, { x: -0.84, y: -0.05, z: -1.24 },
];

export class Vehicle {
  constructor(world) {
    this.world = world;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setCcdEnabled(true)
        .setAngularDamping(0.35)
        .setAdditionalMassProperties(
          TUNING.mass, { x: 0, y: -0.28, z: 0.02 }, { x: 2500, y: 2800, z: 950 }, { x: 0, y: 0, z: 0, w: 1 },
        ),
    );
    // Lower body and cabin. The weight is set above, so the shapes add none.
    const lower = RAPIER.ColliderDesc.cuboid(0.8, 0.27, 1.88).setTranslation(0, 0.12, 0);
    const cabin = RAPIER.ColliderDesc.cuboid(0.7, 0.4, 1.05).setTranslation(0, 0.95, -0.7);
    for (const shape of [lower, cabin]) world.createCollider(shape.setDensity(0).setFriction(0.35), this.body);

    this.controller = world.createVehicleController(this.body);
    WHEELS.forEach((w, i) => {
      const c = this.controller;
      c.addWheel(w, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, TUNING.springRest, WHEEL_RADIUS);
      c.setWheelSuspensionStiffness(i, TUNING.springStiffness);
      c.setWheelSuspensionCompression(i, 3.4);
      c.setWheelSuspensionRelaxation(i, 4.4);
      c.setWheelMaxSuspensionTravel(i, TUNING.springTravel);
      c.setWheelMaxSuspensionForce(i, 45000);
      c.setWheelSideFrictionStiffness(i, 0.9);
    });

    this.steer = 0;
    this.speed = 0;
    this.braking = false;
    this.wheels = WHEELS.map(() => ({ length: TUNING.springRest, spin: 0, steer: 0, contact: false }));
    this.placeOnTrack(0);
  }

  placeOnTrack(index) {
    const p = trackPose(index);
    this.body.setTranslation({ x: p.x, y: p.y + 1.15, z: p.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steer = 0;
    this.teleported = true; // tells the renderer not to glide between the two places
  }

  reset() {
    const p = this.body.translation();
    this.placeOnTrack(nearestTrackIndex(p.x, p.z));
  }

  /** Jeep's own up direction, vertical part: 1 is upright, -1 is on its roof. */
  uprightness() {
    const q = this.body.rotation();
    return 1 - 2 * (q.x * q.x + q.z * q.z);
  }

  /** Forward speed in m/s. Negative when reversing. */
  measureSpeed() {
    const q = this.body.rotation(), v = this.body.linvel();
    const fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    return v.x * fx + v.y * fy + v.z * fz;
  }

  /** Run once per physics step. input: { forward, reverse, left, right, brake } as true/false. */
  update(input) {
    const { controller: c, body } = this;
    const speed = (this.speed = this.measureSpeed());
    const abs = Math.abs(speed);

    // Pedals. Asking for the opposite direction brakes first, then drives.
    const want = (input.forward ? 1 : 0) - (input.reverse ? 1 : 0);
    const changing = want !== 0 && want * speed < -0.8;
    this.braking = input.brake || changing;
    let force = 0;
    if (want && !this.braking) {
      const limit = want > 0 ? TUNING.topSpeed : TUNING.reverseSpeed;
      force = want * Math.min(TUNING.engineForce, TUNING.enginePower / Math.max(abs, 1)) * clamp((limit - abs) / 3, 0, 1);
    }

    // Rapier's brake value is an impulse (N·s) per wheel per step.
    const wheelBrake = (decel) => (decel * TUNING.mass * STEP) / 4;
    let brake = 0;
    if (this.braking) brake = wheelBrake(TUNING.brakeDecel);
    else if (!want) brake = wheelBrake(abs < 0.6 ? 5 : 0.9); // engine braking, and holding still on hills

    // Steering is gentler at speed, and the wheel takes time to turn.
    const maxSteer = lerp(TUNING.steerSlow, TUNING.steerFast, clamp(abs / TUNING.topSpeed, 0, 1) ** 0.6);
    const target = ((input.left ? 1 : 0) - (input.right ? 1 : 0)) * maxSteer;
    this.steer += clamp(target - this.steer, -2.4 * STEP, 2.4 * STEP);

    const p = body.translation();
    const onMud = roadDistanceAt(p.x, p.z) < ROAD_HALF_WIDTH + 1;
    const grip = onMud ? TUNING.gripMud : TUNING.gripGrass;

    for (let i = 0; i < 4; i++) {
      c.setWheelEngineForce(i, force / 4);
      c.setWheelBrake(i, brake);
      c.setWheelFrictionSlip(i, grip);
      if (i < 2) c.setWheelSteering(i, this.steer);
    }

    // Air drag, plus the pull of soft ground.
    const v = body.linvel();
    const total = Math.hypot(v.x, v.y, v.z);
    const grounded = this.wheels.some((w) => w.contact);
    const drag = (0.9 * total + (grounded ? (onMud ? 14 : 45) : 0)) * STEP;
    body.applyImpulse({ x: -v.x * drag, y: -v.y * drag, z: -v.z * drag }, true);

    c.updateVehicle(STEP, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, WHEEL_RAYS);
    this.wheels.forEach((w, i) => {
      w.length = c.wheelSuspensionLength(i) ?? TUNING.springRest;
      w.spin = c.wheelRotation(i) ?? 0;
      w.steer = i < 2 ? this.steer : 0;
      w.contact = c.wheelIsInContact(i);
    });
  }
}
