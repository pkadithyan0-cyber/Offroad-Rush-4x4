// Smooth third-person camera that follows behind the jeep.
import { PerspectiveCamera, Vector3, MathUtils } from 'three';
import { heightAt } from './world.js';

const { damp } = MathUtils;

export class FollowCamera {
  constructor() {
    this.camera = new PerspectiveCamera(58, 1, 0.3, 1400);
    this.yaw = 0;
    this.focus = new Vector3();
    this.ahead = new Vector3();
  }

  /** Jump straight to the jeep, used at the start and after a reset. */
  snap(position, yaw) {
    this.yaw = yaw;
    this.focus.copy(position);
    this.place(0);
  }

  update(position, yaw, speed, dt) {
    // Turn the short way round, following a little behind the jeep's own turning.
    const difference = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += difference * (1 - Math.exp(-3.8 * dt));
    this.focus.x = position.x;
    this.focus.z = position.z;
    this.focus.y = damp(this.focus.y, position.y, 9, dt); // softens bumps
    this.place(speed, dt);
  }

  place(speed, dt = 1) {
    const { camera, focus } = this;
    const portrait = camera.aspect < 1;
    const fast = MathUtils.clamp(speed / 29, 0, 1);
    const distance = (portrait ? 8.6 : 6.6) + fast * 1.5;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    camera.position.set(focus.x - sin * distance, focus.y + 2.45, focus.z - cos * distance);
    // Never go under a hill.
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 1.1);
    this.ahead.set(focus.x + sin * 4, focus.y + 0.75, focus.z + cos * 4);
    camera.lookAt(this.ahead);
    const fov = (portrait ? 68 : 56) + fast * 12;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = damp(camera.fov, fov, 4, dt);
      camera.updateProjectionMatrix();
    }
  }
}
