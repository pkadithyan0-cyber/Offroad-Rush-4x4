// The vehicles you see: a 3D model with a man at the wheel, painted and equipped to the
// player's choice. The physics is in vehicle.ts.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAINTS, RIMS, vehicleDef, type Loadout, type VehicleId } from '@/shared/vehicles';
import { loadModel, model } from './assets';
import { createDriver } from './driver';
import { rideHeight, wheelMounts } from './vehicle';

type P3 = [number, number, number];
/** Where lights and optional parts go, in model space. Mirrored parts are given for the left. */
interface Fittings {
  head: P3; tail: P3;
  /** Lamps to add, where the model has none. */
  lens?: 'tail' | 'both';
  /** Height, front, back and half width of a roof rack. */
  rack?: [number, number, number, number];
  /** Height, depth and half width of a light bar. */
  bar?: [number, number, number];
  /** Foot of the snorkel, its height, and how far it leans back. */
  snorkel?: [...P3, number, number];
  seat?: P3;
}
const FITTINGS: Record<VehicleId, Fittings> = {
  'trail-boss': { head: [0.45, 1.34, 1.64], tail: [0.7, 1.3, -1.99], bar: [2.24, -0.1, 0.55], seat: [0, 0.07, 0.03] },
  classic: { head: [0.53, 0.975, 1.75], tail: [0.69, 0.9, -1.90], rack: [1.94, 0.25, -1.95, 0.62], bar: [2.0, 0.42, 0.5], snorkel: [-0.86, 1.12, 0.78, 0.92, 0.12] },
  ridgeback: { head: [0.52, 0.83, 2.05], tail: [0.71, 0.9, -2.38], snorkel: [-0.84, 0.98, 0.95, 0.72, 0.42] },
  nomad: { head: [0.46, 1.01, 1.90], tail: [0.7, 1.12, -2.18], bar: [1.93, 0.16, 0.5] },
  'dust-devil': { head: [0.32, 0.92, 1.33], tail: [0.3, 0.82, -1.42], lens: 'tail' },
  'desert-buggy': { head: [0.635, 1.135, 1.34], tail: [0.45, 1.09, -1.88], lens: 'tail', bar: [1.87, -0.1, 0.42] },
  'mountain-king': { head: [0.57, 1.375, 2.40], tail: [0.82, 1.48, -2.39], rack: [2.33, 0.55, -2.1, 0.72], bar: [2.38, 0.78, 0.6], snorkel: [-1.08, 1.5, 1.0, 0.86, 0.36] },
  'thunder-raptor': { head: [0.8, 1.13, 2.33], tail: [0.96, 1.1, -2.80], seat: [0, 0.065, 0.26] },
  'rock-crawler': { head: [0.68, 1.36, 1.98], tail: [0.62, 1.45, -1.88], lens: 'tail', bar: [2.31, 0.1, 0.5], seat: [0, -0.02, 0.16] },
  'iron-explorer': { head: [0.61, 1.0, 1.95], tail: [0.8, 0.87, -2.52], lens: 'both', bar: [2.12, 0.62, 0.55], snorkel: [0.93, 1.2, 0.95, 0.86, 0.1] },
};
/** The equipment that can be chosen for each vehicle. */
export const equipmentOf = (id: VehicleId) => {
  const f = FITTINGS[id], { shape } = vehicleDef(id);
  return { rack: shape.rack || !!f.rack, lights: shape.lights || !!f.bar, snorkel: !!f.snorkel };
};

const path = (id: VehicleId, low: boolean) => `vehicles/${id}${low ? '-low' : ''}`;
/** Loads everything needed to show these vehicles. */
export const loadVehicle = (id: VehicleId, low = false) => Promise.all([loadModel(path(id, low)), loadModel(`drivers/driver-${vehicleDef(id).driver}`)]);

// Every part goes in a list by material; each list becomes one mesh (fast to draw).
class PartList {
  private readonly lists = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(material: THREE.Material, geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    if (!this.lists.has(material)) this.lists.set(material, []);
    this.lists.get(material)!.push(g);
  }
  build() {
    const group = new THREE.Group();
    for (const [material, list] of this.lists) group.add(new THREE.Mesh(mergeGeometries(list), material));
    return group;
  }
}
const box = (w: number, h: number, d: number, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const tube = (r: number, len: number, sides = 10) => new THREE.CylinderGeometry(r, r, len, sides);
const HALF = Math.PI / 2;

function equipment(loadout: Loadout, black: THREE.Material, lamp: THREE.Material) {
  const p = new PartList(), { rack, bar, snorkel } = FITTINGS[loadout.vehicle];
  if (loadout.rack && rack) {
    const [y, front, back, half] = rack, length = front - back, middle = (front + back) / 2, bars = Math.max(4, Math.round(length / 0.28));
    for (const s of [-1, 1]) {
      p.add(black, tube(0.018, length), s * half, y + 0.2, middle, HALF);
      p.add(black, tube(0.022, length), s * half, y + 0.1, middle, HALF);
      for (const t of [0.04, 0.35, 0.65, 0.96]) p.add(black, tube(0.015, 0.2, 8), s * half, y + 0.1, front - t * length);
    }
    for (let i = 0; i < bars; i++) p.add(black, box(half * 2, 0.018, 0.05, 0.005), 0, y + 0.1, front - 0.03 - (i / (bars - 1)) * (length - 0.06));
    for (const z of [front, back]) p.add(black, tube(0.018, half * 2), 0, y + 0.2, z, 0, 0, HALF);
    p.add(black, box(half * 0.9, 0.24, 0.5, 0.04), half * 0.35, y + 0.24, back + 0.42);
  }
  if (loadout.lights && bar) {
    const [y, z, half] = bar, count = Math.round(half / 0.075);
    p.add(black, box(half * 2 + 0.06, 0.1, 0.08), 0, y + 0.03, z);
    for (const s of [-1, 1]) p.add(black, box(0.03, 0.1, 0.05), s * half * 0.86, y - 0.04, z - 0.01);
    for (let i = 0; i < count; i++) p.add(lamp, box((half * 2) / count - 0.025, 0.066, 0.02, 0.006), -half + ((i + 0.5) * half * 2) / count, y + 0.03, z + 0.036);
  }
  if (loadout.snorkel && snorkel) {
    const [x, y, z, height, lean] = snorkel;
    p.add(black, tube(0.036, height, 14), x, y + (height / 2) * Math.cos(lean), z - (height / 2) * Math.sin(lean), -lean);
    p.add(black, new THREE.SphereGeometry(0.045, 12, 8), x, y, z);
    p.add(black, tube(0.036, 0.26, 14), x, y, z + 0.12, HALF);
    p.add(black, box(0.1, 0.15, 0.13, 0.03), x, y + height * Math.cos(lean) + 0.05, z - height * Math.sin(lean) + 0.02);
  }
  return p.build();
}

/** Adds the chosen paint. In textured models the texture's alpha marks what is painted. */
function painted(source: THREE.MeshStandardMaterial, color: THREE.Color) {
  const m = source.clone();
  if (!m.map) {
    const glossy = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.12, side: THREE.DoubleSide });
    m.dispose();
    return glossy;
  }
  m.envMapIntensity = 1.1;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.paint = { value: color };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 paint;').replace('#include <map_fragment>', `
      vec4 skin = texture2D(map, vMapUv);
      diffuseColor.rgb *= mix(skin.rgb, skin.rgb * paint * 1.3, clamp(skin.a * 2.0 - 1.0, 0.0, 1.0));`);
  };
  m.customProgramCacheKey = () => 'paint';
  return m;
}
/** Recolours the middle of the wheel and leaves the tyre alone. */
function rimmed(source: THREE.MeshStandardMaterial, color: THREE.Color, radius: number, bend: THREE.Matrix4) {
  const m = source.clone();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { rim: { value: color }, rimRadius: { value: radius }, bend: { value: bend } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 bend; varying vec3 vWheel;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWheel = (bend * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rim; uniform float rimRadius; varying vec3 vWheel;').replace('#include <color_fragment>', `#include <color_fragment>
      float bright = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
      diffuseColor.rgb = mix(rim * clamp(0.35 + bright * 1.5, 0.3, 1.15), diffuseColor.rgb, smoothstep(rimRadius * 0.98, rimRadius * 1.02, length(vWheel.yz)));`);
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
}
/** Rim size as a part of the whole wheel. */
const RIM: Record<VehicleId, number> = { 'trail-boss': 0.44, classic: 0.52, ridgeback: 0.6, nomad: 0.58, 'dust-devil': 0.62, 'desert-buggy': 0.55, 'mountain-king': 0.42, 'thunder-raptor': 0.62, 'rock-crawler': 0.42, 'iron-explorer': 0.55 };

let glowMap: THREE.Texture | null = null;
function glow(color: string, size: number) {
  if (!glowMap) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, a] of [[0, 1], [0.16, 0.75], [0.4, 0.2], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    glowMap = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size);
  return s;
}

export type VehicleModel = ReturnType<typeof createVehicleModel>;

/** Builds a vehicle from models that are already loaded. `low` is the light version for other players. */
export function createVehicleModel(loadout: Loadout, low = false) {
  const { shape, driver: man } = vehicleDef(loadout.vehicle), fit = FITTINGS[loadout.vehicle];
  const source = model(path(loadout.vehicle, low)), mounts = wheelMounts(shape), down = -rideHeight(shape);
  const own: THREE.Material[] = [];
  const keep = <T extends THREE.Material>(m: T) => { own.push(m); return m; };
  const color = new THREE.Color(PAINTS[loadout.paint].color), changed = new Map<THREE.Material, THREE.Material>();
  const part = (name: string) => {
    const o = source.getObjectByName(name)?.clone(true);
    o?.traverse((x) => {
      if (!(x instanceof THREE.Mesh)) return;
      const m = x.material as THREE.MeshStandardMaterial, glass = m.name === 'glass';
      x.castShadow = !glass;
      x.receiveShadow = !glass;
      if (glass) x.renderOrder = 2;
      if (m.name !== 'paint') return;
      if (!changed.has(m)) changed.set(m, keep(painted(m, color)));
      x.material = changed.get(m)!;
    });
    return o;
  };

  const group = new THREE.Group(), body = new THREE.Group();
  body.position.y = down;
  group.add(body);
  body.add(part('body')!);
  const rack = part('rack'), lamps = part('lights');
  if (rack && loadout.rack) body.add(rack);
  if (lamps) body.add(lamps);
  const black = keep(new THREE.MeshStandardMaterial({ color: '#17191a', roughness: 0.6, metalness: 0.3 }));
  const lamp = keep(new THREE.MeshStandardMaterial({ color: '#fff6dc', roughness: 0.2, emissive: '#fff0cc', emissiveIntensity: 1.6 }));
  const extras = equipment(loadout, black, lamp);
  extras.traverse((o) => { o.castShadow = true; });
  if (fit.lens) {
    const lens = new PartList(), red = keep(new THREE.MeshStandardMaterial({ color: '#8c1008', roughness: 0.25, emissive: '#ff1a08', emissiveIntensity: 0.25 }));
    for (const s of [-1, 1]) {
      const add = ([x, y, z]: P3, r: number, m: THREE.Material, front: number) => {
        lens.add(black, tube(r * 1.18, 0.05, 20), x * s, y, z, HALF);
        lens.add(m, tube(r, 0.05, 20), x * s, y, z + 0.012 * front, HALF);
      };
      add(fit.tail, 0.05, red, -1);
      if (fit.lens === 'both') add(fit.head, 0.09, lamp, 1);
    }
    extras.add(...lens.build().children);
  }
  body.add(extras);

  // Lights: a glow in front of each lamp
  const brake: THREE.Sprite[] = [];
  for (const s of [-1, 1]) {
    const h = glow('#fff1cf', 0.42), t = glow('#ff1a08', 0.5);
    h.position.set(fit.head[0] * s, fit.head[1], fit.head[2] + 0.06);
    t.position.set(fit.tail[0] * s, fit.tail[1], fit.tail[2] - 0.05);
    own.push(h.material, t.material);
    brake.push(t);
    body.add(h, t);
  }

  // Steering wheel
  const column = new THREE.Group(), spin = new THREE.Group(), rim = part('steering')!, tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), shape.steer.tilt);
  column.position.fromArray(shape.steer.at);
  column.quaternion.copy(tilt);
  const level = new THREE.Group();
  level.quaternion.copy(tilt).invert();
  level.add(rim);
  spin.add(level);
  column.add(spin);
  body.add(column);

  const driver = createDriver(man, shape, fit.seat);
  body.add(driver.group);

  // Each wheel: the holder moves with the suspension and steers; the wheel inside spins.
  const rimColor = loadout.rims === 'alloy' ? null : new THREE.Color(RIMS[loadout.rims].color), rims = new Map<THREE.Material, THREE.Material>();
  const wheels = mounts.map((w) => {
    const holder = new THREE.Group(), spinner = new THREE.Group(), tyre = part('wheel')!, side = new THREE.Group();
    side.add(tyre);
    if (w.x < 0) side.rotation.y = Math.PI; // the rim faces outward
    if (rimColor) {
      tyre.updateMatrixWorld(true);
      tyre.traverse((x) => {
        if (!(x instanceof THREE.Mesh)) return;
        const m = x.material as THREE.MeshStandardMaterial;
        if (!rims.has(m)) rims.set(m, keep(rimmed(m, rimColor, shape.radius * RIM[loadout.vehicle], new THREE.Matrix4().copy(side.matrixWorld).invert().multiply(x.matrixWorld))));
        x.material = rims.get(m)!;
      });
    }
    spinner.add(side);
    holder.add(spinner);
    holder.position.set(w.x, down + shape.radius, w.z);
    group.add(holder);
    return { holder, spinner };
  });

  let braking = false;
  const setBrakeLights = (on: boolean) => {
    if (on === braking) return;
    braking = on;
    for (const s of brake) { s.material.opacity = on ? 1 : 0.28; s.scale.setScalar(on ? 0.85 : 0.4); }
  };
  braking = true;
  setBrakeLights(false);

  return {
    group, wheels, driver, setBrakeLights,
    /** Turns the steering wheel and moves the driver. `steer` is the angle of the front wheels. */
    animate(steer: number, lean: number, pitch: number, dt: number) {
      const turned = -steer * 2.6;
      group.updateWorldMatrix(true, true); // the driver is posed in the world, so the vehicle must be in its new place first
      driver.update(turned, lean, pitch, dt);
      spin.rotation.z = THREE.MathUtils.damp(spin.rotation.z, turned, 16, dt);
    },
    dispose: () => {
      extras.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      own.forEach((m) => m.dispose());
    },
  };
}
