// The jeep you see, built from simple shapes. The physics is in vehicle.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WHEELS, WHEEL_RADIUS } from './vehicle.js';

// Every part goes in a list by material; each list becomes one mesh (fast to draw).
class PartList {
  constructor() { this.lists = new Map(); }

  add(material, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    if (!this.lists.has(material)) this.lists.set(material, []);
    this.lists.get(material).push(g);
  }

  /** Adds the same part on the left and right sides. */
  pair(material, make, x, y, z, rx = 0, ry = 0, rz = 0) {
    this.add(material, make(), x, y, z, rx, ry, rz);
    this.add(material, make(), -x, y, z, rx, -ry, -rz);
  }

  build() {
    const group = new THREE.Group();
    for (const [material, list] of this.lists) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

const box = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const tube = (r, len, sides = 10) => new THREE.CylinderGeometry(r, r, len, sides);

/** A solid shape from a side-view outline of [z, y] points, extruded across the width. */
function profile(points, width) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const bevel = 0.025;
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.translate(0, 0, -(width / 2 - bevel));
  return g.rotateY(-Math.PI / 2); // outline x becomes jeep z
}

export function createJeep() {
  const standard = (color, roughness, metalness = 0, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const paint = standard('#d9560f', 0.32, 0.15);
  const black = standard('#17191a', 0.72);
  const metal = standard('#8d9296', 0.35, 0.85);
  const seat = standard('#3a2f27', 0.9);
  const glass = standard('#1c2a30', 0.06, 0.2, { transparent: true, opacity: 0.55 });
  const lamp = standard('#fff6dc', 0.2, 0, { emissive: '#ffedc0', emissiveIntensity: 1.3 });
  const amber = standard('#ff8c1a', 0.4, 0, { emissive: '#ff7a00', emissiveIntensity: 0.4 });
  const tail = standard('#b01208', 0.4, 0, { emissive: '#ff1606', emissiveIntensity: 0.35 });
  const red = standard('#c21a10', 0.5);

  const p = new PartList();

  // Frame and underside
  p.pair(black, () => box(0.1, 0.13, 3.7), 0.42, -0.2, 0);
  p.add(black, box(1.1, 0.16, 2.6), 0, -0.1, -0.1);

  // Main tub, with door sills lower than the rest
  p.add(paint, box(1.56, 0.66, 1.34, 0.05), 0, 0.27, 0.02);
  p.add(paint, box(1.2, 0.6, 1.25, 0.04), 0, 0.28, -1.3);
  p.add(paint, box(1.56, 0.3, 1.32, 0.05), 0, 0.55, -1.28);
  p.add(paint, box(1.56, 0.7, 0.1, 0.03), 0, 0.35, -1.92);

  // Engine bay, sloping bonnet and cowl
  p.add(paint, box(1.12, 0.62, 1.2, 0.04), 0, 0.27, 1.2);
  p.add(paint, profile([[0.62, 0.5], [0.62, 0.77], [1.2, 0.74], [1.82, 0.67], [1.85, 0.5]], 1.3));
  p.add(black, box(0.42, 0.05, 0.5), 0, 0.76, 1.18, 0.06);
  for (let i = 0; i < 4; i++) p.add(metal, box(0.34, 0.015, 0.03, 0.005), 0, 0.79 - i * 0.007, 1.02 + i * 0.11, 0.06);
  p.pair(black, () => box(0.05, 0.05, 0.14), 0.62, 0.7, 1.45);

  // Front face: seven slots, round headlights, indicators
  p.add(paint, box(1.34, 0.52, 0.1, 0.04), 0, 0.39, 1.86);
  for (let i = -3; i <= 3; i++) p.add(black, box(0.062, 0.33, 0.04, 0.02), i * 0.098, 0.4, 1.905);
  p.pair(metal, () => tube(0.135, 0.06, 20), 0.51, 0.45, 1.9, Math.PI / 2);
  p.pair(lamp, () => tube(0.113, 0.07, 20), 0.51, 0.45, 1.905, Math.PI / 2);
  p.pair(amber, () => tube(0.045, 0.05, 12), 0.51, 0.23, 1.905, Math.PI / 2);

  // Bumpers, bull bar, winch, tow hooks, skid plate
  p.add(black, box(1.66, 0.2, 0.2, 0.04), 0, 0.02, 2.02);
  p.pair(black, () => tube(0.03, 0.5), 0.4, 0.3, 2.06, 0.12);
  p.add(black, tube(0.03, 0.86), 0, 0.54, 2.09, 0, 0, Math.PI / 2);
  p.add(metal, tube(0.075, 0.36, 14), 0, 0.17, 2.04, 0, 0, Math.PI / 2);
  p.pair(black, () => box(0.08, 0.2, 0.18), 0.21, 0.17, 2.04);
  p.pair(red, () => new THREE.TorusGeometry(0.055, 0.02, 6, 12), 0.62, 0.0, 2.14, 0, Math.PI / 2);
  p.add(metal, box(0.9, 0.03, 0.5, 0.01), 0, -0.16, 1.82, -0.5);
  p.add(black, box(1.6, 0.18, 0.16, 0.04), 0, 0.02, -2.03);

  // Wide wheel arches, flat on top with angled ends
  for (const w of [WHEELS[0], WHEELS[2]]) {
    p.pair(black, () => box(0.36, 0.06, 0.74), 0.82, 0.55, w.z);
    p.pair(black, () => box(0.36, 0.06, 0.34), 0.82, 0.44, w.z + 0.48, 0.75);
    p.pair(black, () => box(0.36, 0.06, 0.34), 0.82, 0.44, w.z - 0.48, -0.75);
  }

  // Doors, handles, hinges, side steps
  p.pair(black, () => box(0.012, 0.56, 0.018, 0.004), 0.782, 0.29, 0.56);
  p.pair(black, () => box(0.012, 0.56, 0.018, 0.004), 0.782, 0.29, -0.52);
  p.pair(black, () => box(0.04, 0.035, 0.16), 0.795, 0.48, -0.36);
  p.pair(black, () => box(0.03, 0.06, 0.09), 0.79, 0.45, 0.55);
  p.pair(black, () => box(0.03, 0.06, 0.09), 0.79, 0.15, 0.55);
  p.pair(metal, () => tube(0.045, 1.4), 0.84, -0.14, 0.02, Math.PI / 2);

  // Windscreen, pillars, roof
  const lean = -0.24;
  p.pair(paint, () => box(0.07, 0.72, 0.07), 0.69, 0.93, 0.52, lean);
  p.add(paint, box(1.45, 0.07, 0.07), 0, 0.62, 0.6);
  p.add(glass, box(1.32, 0.62, 0.02, 0.005), 0, 0.94, 0.52, lean);
  p.pair(black, () => box(0.42, 0.015, 0.02, 0.005), 0.3, 0.68, 0.605, 0, 0, 0.1);
  p.pair(black, () => box(0.07, 0.66, 0.08), 0.7, 0.95, -0.55);
  p.pair(black, () => box(0.07, 0.66, 0.08), 0.7, 0.95, -1.86);
  p.add(black, box(1.5, 0.08, 2.4, 0.04), 0, 1.3, -0.74);
  p.pair(glass, () => box(0.015, 0.54, 0.9, 0.005), 0.71, 0.96, -0.06);
  p.pair(glass, () => box(0.015, 0.54, 1.2, 0.005), 0.71, 0.96, -1.2);
  p.add(glass, box(1.3, 0.54, 0.015, 0.005), 0, 0.96, -1.88);

  // Interior: seats, dashboard, steering wheel
  p.pair(seat, () => box(0.46, 0.16, 0.48, 0.06), 0.34, 0.6, -0.2);
  p.pair(seat, () => box(0.46, 0.62, 0.14, 0.06), 0.34, 0.88, -0.46, -0.14);
  p.add(seat, box(1.2, 0.5, 0.16, 0.06), 0, 0.85, -1.35, -0.14);
  p.add(black, box(1.36, 0.2, 0.24, 0.04), 0, 0.68, 0.42);
  p.add(black, new THREE.TorusGeometry(0.16, 0.018, 6, 18), 0.34, 0.86, 0.2, -0.45);

  // Roof rack and light bar
  p.pair(black, () => tube(0.022, 1.9), 0.62, 1.46, -0.82, Math.PI / 2);
  for (let i = 0; i < 6; i++) p.add(black, tube(0.018, 1.24, 8), 0, 1.44, 0.08 - i * 0.36, 0, 0, Math.PI / 2);
  for (const z of [0.1, -0.8, -1.7]) p.pair(black, () => tube(0.018, 0.16, 8), 0.62, 1.38, z);
  p.add(black, box(1.14, 0.12, 0.1), 0, 1.45, 0.34);
  for (let i = 0; i < 6; i++) p.add(lamp, box(0.15, 0.08, 0.03, 0.01), -0.45 + i * 0.18, 1.45, 0.392);
  p.add(seat, box(0.7, 0.24, 0.5, 0.05), -0.1, 1.58, -1.3);
  p.pair(red, () => box(0.13, 0.32, 0.4, 0.04), 0.5, 1.6, -0.75);

  // Snorkel and mirrors
  p.add(black, tube(0.035, 0.86), -0.8, 1.03, 0.6, lean);
  p.add(black, tube(0.035, 0.3), -0.75, 0.62, 0.78, Math.PI / 2);
  p.add(black, box(0.11, 0.15, 0.13), -0.8, 1.48, 0.51);
  p.pair(black, () => box(0.2, 0.03, 0.03), 0.84, 0.76, 0.44);
  p.pair(black, () => box(0.05, 0.18, 0.22), 0.96, 0.82, 0.44, 0, Math.PI / 2 - 0.2);

  // Rear lights and spare wheel
  p.pair(black, () => box(0.15, 0.25, 0.06), 0.68, 0.5, -1.97);
  p.pair(tail, () => box(0.11, 0.19, 0.05), 0.68, 0.5, -1.99);

  const group = p.build();
  const wheel = createWheel();
  const spare = wheel.clone();
  spare.rotation.y = Math.PI / 2;
  spare.position.set(0, 0.62, -2.14);
  spare.scale.setScalar(0.86);
  group.add(spare);

  // Each wheel: the holder moves with the suspension and steers; the wheel inside spins.
  const wheels = WHEELS.map((w) => {
    const holder = new THREE.Group(), spinner = new THREE.Group(), tyre = wheel.clone();
    if (w.x < 0) tyre.rotation.y = Math.PI; // rim faces outward
    spinner.add(tyre);
    holder.add(spinner);
    holder.position.set(w.x, w.y, w.z);
    group.add(holder);
    return { holder, spinner };
  });
  // The axles rise, fall and tilt with the wheels.
  const axles = [0, 2].map(() => {
    const list = new PartList();
    list.add(black, tube(0.05, 1.5), 0, 0, 0, 0, 0, Math.PI / 2);
    list.add(black, new THREE.SphereGeometry(0.14, 12, 8), 0.1, 0, 0);
    const axle = list.build();
    group.add(axle);
    return axle;
  });

  return { group, wheels, axles, setBrakeLights: (on) => { tail.emissiveIntensity = on ? 3 : 0.35; } };
}

/** Chunky mud tyre. Its axle runs along X and the rim faces +X. */
function createWheel() {
  const rubber = new THREE.MeshStandardMaterial({ color: '#1b1a19', roughness: 0.95 });
  const alloy = new THREE.MeshStandardMaterial({ color: '#b9bdc0', roughness: 0.35, metalness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.7, metalness: 0.3 });
  const p = new PartList();
  const R = WHEEL_RADIUS - 0.025, half = 0.155;
  const outline = [[0.255, -half + 0.02], [0.33, -half - 0.012], [R - 0.05, -half], [R, -half + 0.045], [R, half - 0.045], [R - 0.05, half], [0.33, half + 0.012], [0.255, half - 0.02]];
  p.add(rubber, new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 28), 0, 0, 0, 0, 0, -Math.PI / 2);
  const lugs = 18;
  for (let i = 0; i < lugs; i++) {
    for (const side of [-1, 1]) {
      const a = ((i + (side > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2;
      const lug = new THREE.BoxGeometry(0.135, 0.045, 0.072).rotateY(side * 0.35);
      lug.translate(side * 0.085, R, 0);
      p.add(rubber, lug, 0, 0, 0, a);
    }
  }
  p.add(dark, new THREE.CylinderGeometry(0.262, 0.262, 0.2, 24), 0, 0, 0, 0, 0, Math.PI / 2);
  p.add(alloy, new THREE.TorusGeometry(0.25, 0.02, 8, 28), 0.135, 0, 0, 0, Math.PI / 2);
  p.add(alloy, new THREE.CylinderGeometry(0.075, 0.085, 0.07, 14), 0.13, 0, 0, 0, 0, -Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.add(alloy, new THREE.BoxGeometry(0.035, 0.2, 0.07).translate(0.115, 0.155, 0), 0, 0, 0, a);
    p.add(dark, new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6).rotateZ(Math.PI / 2).translate(0.17, 0.05, 0), 0, 0, 0, a + 0.5);
  }
  return p.build();
}
