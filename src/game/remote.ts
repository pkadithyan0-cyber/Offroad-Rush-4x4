// Another player's vehicle: smoothed between server updates, and solid to bump into.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Motion } from '@/shared/protocol';
import { vehicleDef, type Loadout } from '@/shared/vehicles';
import type { World } from '@/shared/world';
import { createVehicleModel } from './models';
import { OBSTACLE_GROUPS } from './physics';
import { bodyBoxes, wheelMounts } from './vehicle';

const DELAY = 130; // ms behind the server, so there are always two updates to blend between

function nameTag(name: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.font = '600 58px "Barlow Condensed", "Arial Narrow", sans-serif';
  const width = Math.min(500, ctx.measureText(name).width + 40);
  ctx.fillStyle = 'rgba(18,21,14,.72)';
  ctx.fillRect(256 - width / 2, 8, width, 78);
  ctx.fillStyle = '#ff8a1f';
  ctx.fillRect(256 - width / 2, 82, width, 6);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 256, 47, 480);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, fog: false, toneMapped: false }));
  sprite.scale.set(3.2, 0.6, 1);
  sprite.position.y = 2.4;
  sprite.renderOrder = 4;
  return sprite;
}

export class RemoteVehicle {
  readonly model;
  readonly position = new THREE.Vector3();
  private readonly shape; private readonly mounts;
  private readonly tag: THREE.Sprite;
  private readonly body: RAPIER.RigidBody;
  private readonly colliders: RAPIER.Collider[];
  private readonly history: { t: number; motion: Motion; epoch: number }[] = [];
  private epoch = 0;
  private spin = 0;
  /** Passes through others after a respawn, until there is space. */
  ghost = false;
  private readonly from = new THREE.Quaternion();
  private readonly to = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();

  constructor(private readonly physics: RAPIER.World, private readonly world: World, name: string, loadout: Loadout, shadows: boolean) {
    this.shape = vehicleDef(loadout.vehicle).shape;
    this.mounts = wheelMounts(this.shape);
    this.model = createVehicleModel(loadout, true);
    this.tag = nameTag(name);
    this.model.group.add(this.tag);
    if (!shadows) this.model.group.traverse((o) => { o.castShadow = false; });
    this.body = physics.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.colliders = bodyBoxes(this.shape).map(({ size, at }) => RAPIER.ColliderDesc.cuboid(...size).setTranslation(...at))
      .map((d) => physics.createCollider(d.setFriction(0.3).setCollisionGroups(OBSTACLE_GROUPS), this.body));
  }

  push(t: number, motion: Motion, epoch: number) {
    if (this.history.length && t <= this.history.at(-1)!.t) return;
    if (epoch !== this.epoch) { this.epoch = epoch; this.history.length = 0; this.ghost = true; }
    this.history.push({ t, motion, epoch });
    if (this.history.length > 20) this.history.shift();
  }

  /** Moves to where the player was a moment ago. */
  update(now: number, dt: number, mine: THREE.Vector3) {
    const h = this.history;
    if (!h.length) return;
    const t = now - DELAY;
    let i = h.length - 1;
    while (i > 0 && h[i - 1].t > t) i--;
    // Between two updates, or a short way beyond the last one.
    const b = h[Math.max(i, Math.min(1, h.length - 1))], a = h[Math.max(0, h.indexOf(b) - 1)];
    const f = a === b ? 1 : THREE.MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1 + 200 / Math.max(50, b.t - a.t));
    const { group, wheels } = this.model;
    const lastX = this.position.x, lastZ = this.position.z;
    this.position.set(a.motion[0], a.motion[1], a.motion[2]).lerp(this.at.set(b.motion[0], b.motion[1], b.motion[2]), f);
    group.position.copy(this.position);
    this.from.set(a.motion[3], a.motion[4], a.motion[5], a.motion[6]);
    this.to.set(b.motion[3], b.motion[4], b.motion[5], b.motion[6]);
    group.quaternion.slerpQuaternions(this.from, this.to, Math.min(f, 1));

    // Wheels follow the ground and roll with the distance covered.
    const forward = this.at.set(0, 0, 1).applyQuaternion(group.quaternion);
    const moved = (this.position.x - lastX) * forward.x + (this.position.z - lastZ) * forward.z;
    if (Math.abs(moved) < 4) this.spin += moved / this.shape.radius;
    wheels.forEach(({ holder, spinner }, k) => {
      const w = this.mounts[k];
      this.at.set(w.x, 0, w.z).applyQuaternion(group.quaternion).add(this.position);
      const y = this.world.heightAt(this.at.x, this.at.z) + this.shape.radius - this.at.y;
      holder.position.y = THREE.MathUtils.damp(holder.position.y, THREE.MathUtils.clamp(y, w.y - 0.62, w.y - 0.12), 18, dt);
      holder.rotation.y = k < 2 ? b.motion[7] : 0;
      spinner.rotation.x = this.spin;
    });
    this.model.setBrakeLights(b.motion[8] === 1);

    const distance = this.position.distanceTo(mine);
    this.model.driver.setVisible(distance < 90);
    if (distance < 45) this.model.animate(b.motion[7], 0, 0, dt);
    this.tag.visible = distance > 4 && distance < 130;
    if (this.ghost && distance > 5.6) this.ghost = false;
    for (const c of this.colliders) c.setEnabled(!this.ghost);
    this.body.setNextKinematicTranslation(this.position);
    this.body.setNextKinematicRotation(group.quaternion);
  }

  dispose() {
    this.physics.removeRigidBody(this.body);
    this.model.group.removeFromParent();
    this.tag.material.map?.dispose();
    this.tag.material.dispose();
    this.model.dispose();
  }
}
