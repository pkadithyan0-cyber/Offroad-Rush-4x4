// Bridges and piers: planks, beams, railings and the posts that carry them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DECK_HALF, type World } from '@/shared/world';

type P = [number, number, number];
/** A beam from one place to another. */
export function beam(a: P, b: P, width: number, height: number) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), length = from.distanceTo(to), d = to.clone().sub(from);
  const up = Math.hypot(d.x, d.z) < 0.01;
  return new THREE.BoxGeometry(width, height, length)
    .applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(up ? -Math.PI / 2 : -Math.atan2(d.y, Math.hypot(d.x, d.z)), up ? 0 : Math.atan2(d.x, d.z), 0, 'YXZ')))
    .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

export function createBridges(world: World, planks: THREE.Texture, colours: [string, string]) {
  const group = new THREE.Group();
  planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
  const deck = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.85 }), timber = new THREE.MeshStandardMaterial({ color: '#6d5038', roughness: 0.9 });
  const paint = colours.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  for (const bridge of world.bridges) {
    const line = world.deckLine(bridge), top: number[] = [], uv: number[] = [], index: number[] = [], wood: THREE.BufferGeometry[] = [], rails: THREE.BufferGeometry[][] = [[], []];
    let along = 0, post = 0, pile = 0;
    line.forEach((p, i) => {
      const q = line[Math.max(0, i - 1)], step = Math.hypot(p.x - q.x, p.z - q.z), at = (o: number, y: number): P => [p.x + p.nx * o, p.y + y, p.z + p.nz * o], before = (o: number, y: number): P => [q.x + q.nx * o, q.y + y, q.z + q.nz * o];
      along += step; post += step; pile += step;
      for (const side of [1, -1]) { top.push(...at(side * (DECK_HALF + 0.25), 0)); uv.push((side + 1) * 1.5, along / 4); }
      if (i) {
        const a = i * 2;
        index.push(a - 2, a, a - 1, a - 1, a, a + 1);
        for (const o of [-1, 1]) {
          wood.push(beam(before(o * (DECK_HALF + 0.1), -0.32), at(o * (DECK_HALF + 0.1), -0.32), 0.34, 0.55), beam(before(o * 2.4, -0.4), at(o * 2.4, -0.4), 0.3, 0.6));
          rails[Math.floor(i / 2) % 2].push(beam(before(o * (DECK_HALF + 0.12), 1.05), at(o * (DECK_HALF + 0.12), 1.05), 0.16, 0.2));
          wood.push(beam(before(o * (DECK_HALF + 0.12), 0.55), at(o * (DECK_HALF + 0.12), 0.55), 0.09, 0.14));
        }
      }
      if (post > 2.8 || !i || i === line.length - 1) {
        post = 0;
        for (const o of [-1, 1]) wood.push(beam(at(o * (DECK_HALF + 0.12), -0.4), at(o * (DECK_HALF + 0.12), 1.2), 0.2, 0.2));
      }
      if (pile > 7.5) {
        // A frame of posts down to the ground, with crossed braces
        pile = 0;
        const foot = (o: number): P => { const x = p.x + p.nx * o, z = p.z + p.nz * o; return [x, world.groundAt(x, z) - 1, z]; }, posts = [-5.4, 0, 5.4].map((o) => ({ o, foot: foot(o * 1.08) }));
        const height = p.y - Math.min(...posts.map((f) => f.foot[1])) - 1;
        if (height < 1.6) return;
        for (const f of posts) wood.push(new THREE.CylinderGeometry(0.21, 0.25, p.y - 0.6 - f.foot[1], 8).translate(p.x + p.nx * f.o, (p.y - 0.6 + f.foot[1]) / 2, p.z + p.nz * f.o));
        wood.push(beam(at(-6.3, -0.8), at(6.3, -0.8), 0.34, 0.36));
        if (height > 3) for (const [a, b] of [[-5.4, 0], [0, 5.4], [0, -5.4], [5.4, 0]]) wood.push(beam(at(a, -1), at(b, -Math.min(height, 5.5)), 0.12, 0.2));
      }
    });
    const surface = new THREE.BufferGeometry();
    surface.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
    surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    surface.setIndex(index);
    surface.computeVertexNormals();
    deck.side = THREE.DoubleSide;
    for (const [geometry, material] of [[surface, deck], [mergeGeometries(wood), timber], [mergeGeometries(rails[0]), paint[0]], [mergeGeometries(rails[1]), paint[1]]] as const) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}
