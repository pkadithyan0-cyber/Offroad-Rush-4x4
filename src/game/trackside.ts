// Checkpoint gates and the obstacles on the road.
import * as THREE from 'three';
import { createRandom } from '@/shared/noise';
import type { World } from '@/shared/world';
import { model } from './assets';
import { createBridges } from './bridges';
import { RAMP } from './physics';
import { createRoadside, PAINT } from './roadside';
import { LOOKS } from './themes';

function banner(text: string, checked: boolean) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = checked ? '#15180f' : '#ff8a1f';
  ctx.fillRect(0, 0, 1024, 96);
  if (checked) {
    ctx.fillStyle = '#f3efe2';
    for (let x = 0; x < 1024; x += 24) for (let y = 0; y < 96; y += 24) {
      if ((x < 288 || x >= 736) && (x + y) % 48 === 0) ctx.fillRect(x, y, 24, 24);
    }
  }
  ctx.fillStyle = checked ? '#ff8a1f' : '#15180f';
  ctx.font = '700 74px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Weathered boards across a ramp */
function plankTexture() {
  const c = document.createElement('canvas'), random = createRandom(4);
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    const light = 34 + random() * 14;
    ctx.fillStyle = `hsl(${28 + random() * 8} 32% ${light}%)`;
    ctx.fillRect(0, i * 32, 256, 32);
    for (let k = 0; k < 26; k++) {
      ctx.fillStyle = `hsl(28 30% ${light - 14 + random() * 22}% / 0.35)`;
      ctx.fillRect(random() * 256, i * 32 + random() * 31, 30 + random() * 160, 1);
    }
    ctx.fillStyle = '#1c130c';
    ctx.fillRect(0, i * 32, 256, 2.5);
    for (const x of [12, 240]) ctx.fillRect(x, i * 32 + 14, 4, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createTrackside(world: World) {
  const group = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#23261f', roughness: 0.6, metalness: 0.4 });
  const passed = new THREE.Color('#5d6353'), next = new THREE.Color('#ffffff'), waiting = new THREE.Color('#b9bcae');

  const gates = world.gates.map((gate, i) => {
    const g = new THREE.Group();
    g.position.set(gate.x, 0, gate.z);
    g.rotation.y = Math.atan2(gate.tx, gate.tz);
    let low = Infinity;
    const posts = [-1, 1].map((side) => {
      const ground = world.heightAt(gate.x + gate.tz * side * 7.6, gate.z - gate.tx * side * 7.6);
      low = Math.min(low, ground);
      return { side, ground };
    });
    const top = Math.max(gate.y, low, ...posts.map((p) => p.ground)) + 5;
    for (const { side, ground } of posts) {
      const height = top - ground + 0.6;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, height, 10), steel);
      post.position.set(side * 7.6, top - height / 2 + 0.3, 0);
      post.castShadow = true;
      g.add(post);
    }
    const front = new THREE.MeshStandardMaterial({ map: banner(i ? `CHECKPOINT ${i}` : 'OFFROAD RUSH', !i), roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0 });
    front.emissiveMap = front.map;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.4, 0.12), [steel, steel, steel, steel, front, front]);
    sign.position.y = top;
    sign.castShadow = true;
    g.add(sign);
    group.add(g);
    return front;
  });

  const planks = plankTexture();
  group.add(createBridges(world, planks, PAINT[world.def.theme].rail), createRoadside(world, planks));

  // Obstacles
  const bark = new THREE.MeshStandardMaterial({ color: '#5c4330', roughness: 0.95 });
  const plank = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.85 });
  const stripe = new THREE.MeshStandardMaterial({ color: '#ff8a1f', roughness: 0.7 });
  const look = LOOKS[world.def.theme], random = createRandom(33);
  /** A copy of a model from the nature set. */
  const natural = (name: string, tint?: string) => {
    const o = model(`nature/${name}`).getObjectByName('a')!.clone();
    o.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      m.castShadow = m.receiveShadow = true;
      if (tint) { m.material = m.material.clone(); m.material.color.set(tint); }
    });
    const holder = new THREE.Group();
    holder.add(o);
    return holder;
  };
  for (const o of world.obstacles) {
    const g = new THREE.Group();
    g.position.set(o.x, o.y, o.z);
    g.rotation.set(-o.pitch, o.yaw, 0, 'YXZ');
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    if (o.kind === 'log') {
      g.rotation.set(0, o.yaw, 0);
      const log = natural('log');
      log.scale.set(1.9, 3.3, 3.3);
      log.position.y = -0.3;
      g.add(log);
    } else if (o.kind === 'boulder') {
      const stone = look.rocks[random() < 0.6 ? 0 : 1], rock = natural(stone.model, stone.tint);
      rock.scale.setScalar(o.size * 1.2);
      rock.position.y = -o.size * 0.2;
      rock.rotation.y = random() * 6.283;
      g.add(rock);
    } else if (o.kind === 'tyres') {
      for (const [x, z, high] of [[-0.44, -0.26, 4], [0.44, -0.26, 4], [0, 0.5, 3]]) {
        for (let k = 0; k < high; k++) {
          const tyre = natural('tyre');
          const lying = new THREE.Group();
          lying.add(tyre.children[0]);
          lying.rotation.x = -Math.PI / 2;
          lying.position.z = 1;
          tyre.add(lying);
          tyre.scale.setScalar(0.44);
          tyre.rotation.set(0, random() * 6.283, 0);
          tyre.position.set(x + (random() - 0.5) * 0.07, 0.11 + k * 0.235, z + (random() - 0.5) * 0.07);
          g.add(tyre);
        }
      }
    } else {
      const { width: w, length: l, rise } = RAMP, slope = Math.atan2(rise, l), run = Math.hypot(rise, l);
      add(new THREE.BoxGeometry(w, 0.08, run).rotateX(-slope).translate(0, rise / 2, 0), plank);
      for (const x of [-1, 1]) add(new THREE.BoxGeometry(0.14, 0.12, run).rotateX(-slope).translate(x * (w / 2 - 0.07), rise / 2 + 0.02, 0), stripe);
      for (const x of [-1, 0, 1]) add(new THREE.BoxGeometry(0.14, rise + 0.4, 0.14).translate(x * (w / 2 - 0.1), rise / 2 - 0.25, l / 2 - 0.12), bark);
      add(new THREE.BoxGeometry(w, 0.14, 0.1).translate(0, rise * 0.45, l / 2 - 0.1), bark);
    }
    group.add(g);
  }

  return {
    group,
    /** Lights up the next gate and dims the others. */
    setNext(active: number | null) {
      gates.forEach((material, i) => {
        const on = i === active;
        material.color.copy(active === null ? next : on ? next : i < active ? passed : waiting);
        material.emissiveIntensity = on ? 0.55 : 0;
      });
    },
  };
}
