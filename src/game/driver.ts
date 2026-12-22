// The man at the wheel. The skeleton is posed in code: he sits in the seat, both hands
// hold the rim and follow it round, he leans in bends, looks where he is going and blinks.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Shape } from '@/shared/shapes';
import { model } from './assets';

const { damp, clamp } = THREE.MathUtils;
const v = () => new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), a = v(), b = v(), c = v();
const SCALE = 0.0097; // the model is in centimetres, and 1.81 m tall
/** Hips, measured from the middle of the steering wheel. */
const SEAT: [number, number, number] = [0, -0.4, -0.47];

export interface Driver { group: THREE.Group; head: THREE.Object3D; update(steer: number, lean: number, pitch: number, dt: number): void; hideHead(hidden: boolean): void; setVisible(on: boolean): void }

export function createDriver(id: 1 | 2 | 3, { steer }: Shape, seat: readonly [number, number, number] = [0, 0, 0]): Driver {
  const group = new THREE.Group(), body = clone(model(`drivers/driver-${id}`));
  body.scale.multiplyScalar(SCALE);
  group.add(body);
  const bones = new Map<string, THREE.Object3D>();
  const face: THREE.Object3D[] = [];
  body.traverse((o) => {
    bones.set(o.name.replace('Bip01_', ''), o);
    if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
    o.frustumCulled = false; // the pose moves him far from where he was modelled
    o.castShadow = true;
    if (/head|opacity/i.test(((o as THREE.Mesh).material as THREE.Material).name)) face.push(o);
  });
  const bone = (name: string) => bones.get(name)!;
  const at = (name: string, out: THREE.Vector3) => out.setFromMatrixPosition(bone(name).matrixWorld);

  /** Turns a bone in world space, and refreshes everything below it. */
  const turn = (o: THREE.Object3D, rotation: THREE.Quaternion) => {
    o.parent!.getWorldQuaternion(q2);
    const world = o.getWorldQuaternion(new THREE.Quaternion()).premultiply(rotation);
    o.quaternion.copy(q2.invert().multiply(world));
    o.updateMatrixWorld(true);
  };
  /** Points a bone at a place, by the shortest turn. */
  const aim = (name: string, child: string, target: THREE.Vector3) => {
    at(name, a);
    at(child, b).sub(a).normalize();
    turn(bone(name), q1.setFromUnitVectors(b, c.copy(target).sub(a).normalize()));
  };
  /** Two bones reach for a place, and the joint between them points towards `pole`. */
  const reach = (upper: string, lower: string, end: string, target: THREE.Vector3, pole: THREE.Vector3) => {
    const s = at(upper, v()), l1 = at(lower, v()).distanceTo(s), l2 = at(end, v()).distanceTo(at(lower, v()));
    const line = v().subVectors(target, s), d = clamp(line.length(), 0.05, (l1 + l2) * 0.995);
    line.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const side = v().copy(pole).addScaledVector(line, -pole.dot(line)).normalize();
    aim(upper, lower, v().copy(s).addScaledVector(line, along).addScaledVector(side, out));
    aim(lower, end, v().copy(s).addScaledVector(line, d));
  };

  // The rim, in vehicle space. `out` points from the wheel to the driver.
  const centre = v().fromArray(steer.at), X = new THREE.Vector3(1, 0, 0);
  const out = new THREE.Vector3(0, 0, -1).applyAxisAngle(X, steer.tilt), up = new THREE.Vector3(0, 1, 0).applyAxisAngle(X, steer.tilt);
  const hip = v().copy(centre).add(a.fromArray(SEAT)).add(b.fromArray(seat));

  const rest = new Map([...bones].map(([k, o]) => [k, o.quaternion.clone()]));
  // Upper eyelids, and how far each moves to close
  group.updateMatrixWorld(true);
  const lids = ['REyeBlinkTop', 'LEyeBlinkTop'].filter((n) => bones.has(n)).map((n) => {
    const o = bone(n), open = o.position.clone();
    return { o, open, shut: open.clone().add(v().set(0, -0.75, 0).applyQuaternion(o.parent!.getWorldQuaternion(new THREE.Quaternion()).invert())) };
  });
  const pelvisRest = bone('Pelvis').position.clone();

  const rotate = (name: string, axis: THREE.Vector3, angle: number) => turn(bone(name), q1.setFromAxisAngle(axis, angle));
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

  const pose = (wheel: number, lean: number, nod: number, look: number) => {
    for (const [k, o] of bones) o.quaternion.copy(rest.get(k)!);
    bone('Pelvis').position.copy(pelvisRest);
    group.updateMatrixWorld(true);
    const world = group.matrixWorld;
    const place = (p: THREE.Vector3) => p.applyMatrix4(world), dir = (p: THREE.Vector3) => p.transformDirection(world);
    // Hips into the seat
    const pelvis = bone('Pelvis'), target = place(v().copy(hip));
    pelvis.position.copy(pelvis.parent!.worldToLocal(target));
    pelvis.updateMatrixWorld(true);
    const x = dir(v().copy(X)), z = dir(v().copy(Z)), y = dir(v().copy(Y));
    rotate('Pelvis', x, -0.3); // leaning back a little
    rotate('Spine1', x, 0.1 + nod * 0.4);
    rotate('Spine2', z, -lean * 0.5);
    rotate('Neck', x, 0.12);
    rotate('Neck', z, lean * 0.8);
    rotate('Head', x, 0.08 - nod);
    rotate('Head', y, look);
    // Legs: right foot on the pedals
    for (const [s, sign] of [['L', 1], ['R', -1]] as const) {
      const foot = place(v().copy(hip).add(a.set(sign * 0.13, -0.29, 0.74)));
      reach(`${s}_Thigh`, `${s}_Calf`, `${s}_Foot`, foot, dir(v().set(sign * 0.18, 1, 0.2)));
      aim(`${s}_Foot`, `${s}_Toe0`, place(v().copy(hip).add(a.set(sign * 0.15, -0.2, 0.9))));
    }
    // Hands: near ten to three, turning with the rim as far as arms comfortably go
    const turned = clamp(wheel, -1.05, 1.05);
    for (const [s, sign] of [['L', 1], ['R', -1]] as const) {
      const angle = sign * 1.35 - turned; // from the top of the rim, towards his left
      const radial = v().copy(X).multiplyScalar(Math.sin(angle)).addScaledVector(up, Math.cos(angle));
      const grip = v().copy(centre).addScaledVector(radial, steer.r + 0.012);
      const wrist = v().copy(grip).addScaledVector(radial, 0.028).addScaledVector(out, 0.082).addScaledVector(Y, -0.012);
      reach(`${s}_UpperArm`, `${s}_Forearm`, `${s}_Hand`, place(wrist), dir(v().set(sign * 0.75, -1, -0.15)));
      // Fingers point past the rim with the palm on it.
      const hand = bone(`${s}_Hand`), ahead = dir(v().copy(out).multiplyScalar(-1).addScaledVector(radial, -0.18).addScaledVector(up, 0.2).normalize());
      const palm = dir(v().copy(radial).multiplyScalar(-1)), across = v();
      const now = () => {
        const h = at(`${s}_Hand`, v()), f = at(`${s}_Finger2`, v()).sub(h).normalize();
        across.copy(at(`${s}_Finger1`, v())).sub(at(`${s}_Finger4`, v())).normalize();
        return { f, n: v().crossVectors(f, across).multiplyScalar(s === 'L' ? 1 : -1).normalize() };
      };
      turn(hand, q1.setFromUnitVectors(now().f, ahead));
      const n = now().n, flat = v().copy(palm).addScaledVector(ahead, -palm.dot(ahead)).normalize();
      turn(hand, q1.setFromUnitVectors(n, flat));
      // Fingers close around the rim.
      const curl = v().crossVectors(ahead, flat).normalize();
      for (const f of [1, 2, 3, 4]) {
        rotate(`${s}_Finger${f}`, curl, 0.75);
        rotate(`${s}_Finger${f}1`, curl, 1.05);
        rotate(`${s}_Finger${f}2`, curl, 0.7);
      }
      rotate(`${s}_Finger0`, curl, 0.35);
      rotate(`${s}_Finger01`, curl, 0.3);
    }
  };

  let wheel = 0, leaning = 0, nodding = 0, looking = 0, clock = Math.random() * 3, posed = Infinity;
  pose(0, 0, 0, 0);
  return {
    group, head: bone('Head'),
    update(steering, lean, pitch, dt) {
      wheel = damp(wheel, steering, 16, dt);
      leaning = damp(leaning, clamp(lean, -0.35, 0.35), 5, dt);
      nodding = damp(nodding, clamp(pitch, -0.2, 0.2), 6, dt);
      looking = damp(looking, clamp(steering * 0.28, -0.5, 0.5), 4, dt);
      clock += dt;
      // Breathing and small checks of the mirror keep him alive on a straight road.
      const idle = Math.sin(clock * 1.7) * 0.008, glance = Math.max(0, Math.sin(clock * 0.43) - 0.93) * 3.2;
      const key = wheel * 3 + leaning * 5 + nodding * 5 + looking * 3 + idle * 6 + glance * 2;
      if (Math.abs(key - posed) > 0.002) { pose(wheel, leaning, nodding + idle, looking - glance); posed = key; }
      const blink = clock % 3.7 < 0.13;
      for (const { o, open, shut } of lids) o.position.copy(blink ? shut : open);
    },
    hideHead(hidden) { for (const o of face) o.visible = !hidden; },
    setVisible(on) { group.visible = on; },
  };
}
