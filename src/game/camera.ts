// Smooth third-person camera that follows behind the jeep.
import { Euler, PerspectiveCamera, Quaternion, Vector3, MathUtils, type Object3D } from 'three';
import type { Shape } from '@/shared/shapes';
import { rideHeight } from './vehicle';
import type { World } from '@/shared/world';

const { damp, clamp } = MathUtils;
const TURN = new Quaternion(0, 1, 0, 0); // cameras look along -Z, vehicles along +Z

export type CameraView = 'near' | 'far' | 'cockpit' | 'bonnet';
export const VIEWS: CameraView[] = ['near', 'far', 'cockpit', 'bonnet'];

export class FollowCamera {
  readonly camera = new PerspectiveCamera(58, 1, 0.12, 1400);
  view: CameraView = 'near';
  private yaw = 0;
  private readonly focus = new Vector3();
  private readonly ahead = new Vector3();
  private orbitTime = 0;
  private down = 0.09;
  private readonly eye = new Vector3();
  private readonly offset = new Vector3();
  private readonly glance = new Quaternion();
  private readonly angles = new Euler();

  constructor(private readonly world: World, private readonly shape: Shape) {}

  /** Jump straight to the jeep, used at the start and after a reset. */
  snap(position: Vector3, yaw: number) {
    this.yaw = yaw;
    this.focus.copy(position);
    this.place(0);
  }

  update(position: Vector3, yaw: number, speed: number, dt: number) {
    // Turn the short way round, following a little behind the jeep's own turning.
    const difference = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += difference * (1 - Math.exp(-3.8 * dt));
    this.focus.x = position.x;
    this.focus.z = position.z;
    this.focus.y = damp(this.focus.y, position.y, 9, dt); // softens bumps
    this.place(speed, dt);
  }

  private place(speed: number, dt = 1) {
    const { camera, focus } = this;
    const portrait = camera.aspect < 1;
    const fast = MathUtils.clamp(speed / 29, 0, 1);
    const distance = (portrait ? 8.6 : 6.6) * (this.view === 'far' ? 1.5 : 1) + (this.shape.max[2] - this.shape.min[2] - 4) * 0.55 + fast * 1.5;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    camera.position.set(focus.x - sin * distance, focus.y + (this.view === 'far' ? 3.7 : 2.5), focus.z - cos * distance);
    // Never go under a hill.
    camera.position.y = Math.max(camera.position.y, this.world.heightAt(camera.position.x, camera.position.z) + 1.1);
    this.ahead.set(focus.x + sin * 4, focus.y + 0.75, focus.z + cos * 4);
    camera.lookAt(this.ahead);
    const fov = (portrait ? 68 : 56) + fast * 12;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = damp(camera.fov, fov, 4, dt);
      camera.updateProjectionMatrix();
    }
  }

  /** First person: the driver's own eyes. `head` is his head bone, so the view moves with him. */
  cockpit(head: Object3D, position: Vector3, rotation: Quaternion, steer: number, speed: number, dt: number) {
    const { camera } = this, portrait = camera.aspect < 1;
    head.getWorldPosition(this.eye);
    // Look down just enough to see the hands on the wheel.
    const { at, r } = this.shape.steer, own = this.offset.copy(this.eye).sub(position).applyQuaternion(this.glance.copy(rotation).invert());
    const drop = Math.atan2(own.y + 0.105 + rideHeight(this.shape) - at[1] - r * 0.5, Math.max(0.15, at[2] - own.z - 0.1));
    this.down = damp(this.down, clamp(drop - 0.34, 0.09, 0.32), 5, dt);
    camera.quaternion.copy(rotation).multiply(TURN).multiply(this.glance.setFromEuler(this.angles.set(-this.down, clamp(steer, -0.5, 0.5) * 0.5, 0)));
    camera.position.copy(this.eye).add(this.offset.set(0, 0.105, 0.1).applyQuaternion(rotation));
    const fov = (portrait ? 84 : 68) + clamp(speed / 29, 0, 1) * 6;
    camera.fov = damp(camera.fov, fov, 4, dt);
    camera.updateProjectionMatrix();
  }

  /** Just above the bonnet, fixed to the vehicle. */
  ride(position: Vector3, rotation: Quaternion, speed: number, dt: number) {
    const { camera } = this;
    camera.position.set(0, this.shape.max[1] * 0.72 - rideHeight(this.shape) + 0.12, this.shape.wheelbase * 0.3).applyQuaternion(rotation).add(position);
    camera.quaternion.copy(rotation).multiply(TURN);
    const fov = 66 + MathUtils.clamp(speed / 29, 0, 1) * 10;
    camera.fov = damp(camera.fov, fov, 4, dt);
    camera.updateProjectionMatrix();
  }

  /** Circles slowly around the vehicle, leaving room for the menu. */
  circle(position: Vector3, dt: number) {
    const { camera, focus, ahead } = this, portrait = camera.aspect < 1;
    // Swing gently from side to side, always on the sunny side.
    this.orbitTime += dt * 0.11;
    const [sx, , sz] = this.world.def.sky.sunDirection, orbit = Math.atan2(sx, sz) + Math.sin(this.orbitTime) * 0.85;
    focus.set(position.x, focus.y === 0 ? position.y : damp(focus.y, position.y, 5, dt), position.z);
    const distance = portrait ? 13 : 7.4, sin = Math.sin(orbit), cos = Math.cos(orbit);
    camera.position.set(focus.x + sin * distance, focus.y + 1.7, focus.z + cos * distance);
    camera.position.y = Math.max(camera.position.y, this.world.heightAt(camera.position.x, camera.position.z) + 1);
    const aside = portrait ? 0 : 1.9; // look beside the vehicle, so that it stands on the right
    camera.lookAt(ahead.set(focus.x - cos * aside, focus.y + (portrait ? -1.2 : 0.7), focus.z + sin * aside));
    if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
  }
}
