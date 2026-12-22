// Drives a vehicle around the track. Used behind the menu and by the automatic tests.
import { TRACK_POINTS, type World } from '@/shared/world';
import { noInput, type DriveInput, type Vehicle } from './vehicle';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Autopilot {
  readonly input: DriveInput = noInput();
  private lane = 0;
  private slowTime = 0;

  constructor(private readonly map: World, private readonly vehicle: Vehicle, private readonly pace = 1) {}

  /** Call once per physics step. Returns true when stuck and in need of a reset. */
  step(dt: number) {
    const { map, vehicle, input } = this;
    const p = vehicle.body.translation(), q = vehicle.body.rotation();
    const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    const speed = Math.max(vehicle.speed, 0);
    const metres = map.length / TRACK_POINTS;
    const index = map.nearestIndex(p.x, p.z);

    // Keep to the side of the road that is free of obstacles.
    let lane = 0;
    for (const o of map.obstacles) {
      const gap = ((o.index - index + TRACK_POINTS) % TRACK_POINTS) * metres;
      if (gap > 45 && gap < map.length - 4) continue;
      const c = map.trackPose(o.index);
      const side = (o.x - c.x) * Math.cos(c.yaw) - (o.z - c.z) * Math.sin(c.yaw);
      lane = side > 0 ? -2.4 : 2.4;
    }
    this.lane += (lane - this.lane) * Math.min(1, dt * 2.5);

    const target = map.trackPose(index + Math.round((6 + speed * 0.55) / metres), this.lane);
    const error = wrap(Math.atan2(target.x - p.x, target.z - p.z) - yaw);

    // Slow down for the sharpest bend within braking distance.
    let limit = 40;
    for (let d = 4; d < 45; d += 6) {
      const a = map.trackPose(index + Math.round(d / metres)), b = map.trackPose(index + Math.round((d + 9) / metres));
      const bend = Math.abs(wrap(b.yaw - a.yaw)) / 9;
      limit = Math.min(limit, Math.sqrt(6.5 / Math.max(bend, 0.004) + 2 * 5 * d) * this.pace);
    }
    input.forward = speed < limit;
    input.brake = speed > limit + 3;
    // Steering is on or off, so compare with where the wheels already point.
    const want = error * 1.1;
    input.left = want > vehicle.steer + 0.015;
    input.right = want < vehicle.steer - 0.015;

    this.slowTime = Math.abs(vehicle.speed) < 1 || vehicle.uprightness() < 0.3 ? this.slowTime + dt : 0;
    if (this.slowTime < 3) return false;
    this.slowTime = 0;
    return true;
  }
}
