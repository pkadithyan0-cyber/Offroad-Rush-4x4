// Coconut palms and flowers, built here because the nature set has none.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRandom } from '@/shared/noise';

export const BUILT = ['palm', 'flower'];

function drawn(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** One palm leaf: a rib with narrow leaflets to both sides. */
const frondTexture = () => drawn(256, 512, (ctx) => {
  const random = createRandom(9);
  ctx.lineCap = 'round';
  for (let i = 0; i < 62; i++) {
    const t = i / 62, y = 500 - t * 480, reach = 118 * Math.sin(Math.PI * (0.16 + t * 0.8)) ** 0.7;
    for (const side of [-1, 1]) {
      ctx.strokeStyle = `hsl(${78 + random() * 26} ${48 + random() * 16}% ${25 + random() * 17}%)`;
      ctx.lineWidth = 7.5 - t * 2.5;
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + side * reach * 0.55, y - 16, 128 + side * reach, y - 26 - random() * 14 + reach * 0.12);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#a5a94f';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(128, 512); ctx.lineTo(128, 24); ctx.stroke();
});
const barkTexture = () => drawn(64, 256, (ctx) => {
  const random = createRandom(3);
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = `hsl(32 ${16 + random() * 10}% ${42 + random() * 12}%)`;
    ctx.fillRect(0, y, 64, 16);
    ctx.fillStyle = 'rgba(50,36,24,.55)';
    ctx.fillRect(0, y, 64, 3 + random() * 2);
  }
});

function strip(points: { at: THREE.Vector3; across: THREE.Vector3; fold: number }[]) {
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  points.forEach(({ at, across, fold }, i) => {
    const v = i / (points.length - 1);
    for (const [k, u] of [[-1, 0], [0, 0.5], [1, 1]]) {
      position.push(at.x + across.x * k, at.y + across.y * k - Math.abs(k) * fold, at.z + across.z * k);
      uv.push(u, v);
    }
    if (i) for (const k of [0, 1]) { const a = i * 3 + k; index.push(a - 3, a - 2, a, a - 2, a + 1, a); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function palm(seed: number, lean: number, height: number, leaves: number, steps: number, sides: number) {
  const random = createRandom(seed), center = (t: number) => new THREE.Vector3(lean * t * t, height * t, 0);
  const trunk = new THREE.CylinderGeometry(1, 1, 1, sides, steps * 2, true), p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, c = center(t), r = 0.13 + 0.1 * (1 - t) + 0.12 * Math.max(0, 1 - t * 9);
    p.setXYZ(i, c.x + p.getX(i) * r, c.y, p.getZ(i) * r);
  }
  const uv = trunk.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 2.5);
  trunk.computeVertexNormals();
  const top = center(1), crown = Array.from({ length: leaves }, (_, i) => {
    const a = (i / leaves) * 6.283 * 2.4 + random() * 0.4, up = 1.05 - (i / leaves) * 1.35, long = 3.1 + random() * 0.9, wide = 0.95;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), across = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    return strip(Array.from({ length: steps + 1 }, (_, k) => {
      const t = k / steps, reach = long * t * (1 - t * 0.12 * (1 + up)), y = up * long * t * 0.75 - long * 0.78 * t * t;
      return { at: top.clone().addScaledVector(out, reach).add(new THREE.Vector3(0, y, 0)), across: across.clone().multiplyScalar(wide), fold: 0.34 };
    }));
  });
  return { trunk, crown: mergeGeometries(crown), top };
}

function flower(seed: number, colours: string[]) {
  const random = createRandom(seed), parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, colour: string) => {
    const c = new THREE.Color(colour);
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c.toArray()).flat(), 3));
    parts.push(g);
  };
  for (let i = 0; i < 9; i++) paint(new THREE.CircleGeometry(0.17, 5).scale(0.5, 1.5, 1).translate(0, 0.2, 0).rotateX(0.7 + random() * 0.5).rotateY(i * 0.7).toNonIndexed(), i % 2 ? '#3f7a2c' : '#568f35');
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + random(), r = 0.1 + random() * 0.24, h = 0.28 + random() * 0.24, colour = colours[i % colours.length];
    for (let k = 0; k < 5; k++) paint(new THREE.CircleGeometry(0.065, 5).translate(0, 0.075, 0).rotateX(-1.1).rotateY(k * 1.257).translate(Math.cos(a) * r, h, Math.sin(a) * r).toNonIndexed(), colour);
    paint(new THREE.IcosahedronGeometry(0.03, 0).translate(Math.cos(a) * r, h + 0.03, Math.sin(a) * r), '#f7d354');
  }
  return mergeGeometries(parts);
}

const made = new Map<string, THREE.Group>();
export function built(name: string) {
  let root = made.get(name);
  if (root) return root;
  root = new THREE.Group();
  const add = (node: string, ...meshes: THREE.Mesh[]) => { const g = new THREE.Group(); g.name = node; g.add(...meshes); root!.add(g); };
  if (name === 'palm') {
    const leaf = new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8 });
    const bark = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 });
    bark.map!.wrapT = THREE.RepeatWrapping;
    const nut = new THREE.MeshStandardMaterial({ color: '#5f4a26', roughness: 0.8 });
    for (const [node, seed, lean, height] of [['a', 2, 1.1, 7.2], ['b', 8, 2.7, 6.2]] as const) {
      const full = palm(seed, lean, height, 17, 6, 8), far = palm(seed, lean, height, 10, 3, 5);
      const nuts = mergeGeometries([0, 1, 2, 3].map((i) => new THREE.SphereGeometry(0.13, 7, 5).translate(full.top.x + Math.cos(i * 1.7) * 0.2, full.top.y - 0.16, Math.sin(i * 1.7) * 0.2)));
      add(node, new THREE.Mesh(full.trunk, bark), new THREE.Mesh(full.crown, leaf), new THREE.Mesh(nuts, nut));
      add(`${node}-far`, new THREE.Mesh(far.trunk, bark), new THREE.Mesh(far.crown, leaf));
    }
  } else {
    const petals = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
    add('a', new THREE.Mesh(flower(4, ['#d81e5b', '#f0417a', '#e8332a']), petals));
    add('b', new THREE.Mesh(flower(6, ['#f39a1e', '#ffc93c', '#b54ae0']), petals));
  }
  made.set(name, root);
  return root;
}
