// Rapier world: solid ground, trees, rocks, track obstacles and the edge of the map.
import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD_SIZE, CELLS, DECK_HALF, JUMP, type World } from '@/shared/world';
import type { Layout } from '@/shared/scatter';

export const STEP = 1 / 60;

// Collision groups: the high 16 bits say what I am, the low 16 bits say what I touch.
const SOLID = 0x0001, OBSTACLE = 0x0002;
export const WHEEL_RAYS = ((0xffff << 16) | SOLID) >>> 0; // wheels roll on ground and rocks, not up trees
const groups = (me: number) => ((me << 16) | 0xffff) >>> 0;
export const OBSTACLE_GROUPS = groups(OBSTACLE);

export const RAMP = { width: 3.4, length: 5, rise: 0.95 };

/** Rotation from yaw (around Y) and pitch (nose up). */
function rotation(yaw: number, pitch: number) {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(-pitch / 2), sp = Math.sin(-pitch / 2);
  return { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
}

let ready: Promise<void> | null = null;

export async function createPhysics(map: World, { trees, rocks }: Layout) {
  await (ready ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  const addFixed = (desc: RAPIER.ColliderDesc, me: number) => world.createCollider(desc.setCollisionGroups(groups(me)));

  const addWedge = ({ width: w, length: l, rise }: typeof RAMP, at: { x: number; y: number; z: number; yaw: number; pitch: number }) => {
    const wedge = new Float32Array([
      -w / 2, -0.5, -l / 2, w / 2, -0.5, -l / 2, -w / 2, 0.03, -l / 2, w / 2, 0.03, -l / 2,
      -w / 2, -0.5, l / 2, w / 2, -0.5, l / 2, -w / 2, rise, l / 2, w / 2, rise, l / 2,
    ]);
    const desc = RAPIER.ColliderDesc.convexHull(wedge);
    if (desc) addFixed(desc.setTranslation(at.x, at.y, at.z).setRotation(rotation(at.yaw, at.pitch)).setFriction(0.7), SOLID);
  };

  addFixed(
    RAPIER.ColliderDesc.heightfield(CELLS, CELLS, map.heights, { x: WORLD_SIZE, y: 1, z: WORLD_SIZE }).setFriction(0.7),
    SOLID,
  );
  for (const t of trees) {
    addFixed(RAPIER.ColliderDesc.cylinder(2, t.trunk).setTranslation(t.x, t.y + 2, t.z).setFriction(0.3), OBSTACLE);
  }
  for (const r of rocks) {
    if (r.size > 0.45) addFixed(RAPIER.ColliderDesc.ball(r.size * 0.86).setTranslation(r.x, r.y, r.z).setFriction(0.5), SOLID);
  }
  for (const o of map.obstacles) {
    if (o.kind === 'boulder') {
      addFixed(RAPIER.ColliderDesc.ball(o.size * 0.95).setTranslation(o.x, o.y + o.size * 0.3, o.z).setFriction(0.4), OBSTACLE);
    } else if (o.kind === 'tyres') {
      addFixed(RAPIER.ColliderDesc.cylinder(0.55, 0.85).setTranslation(o.x, o.y + 0.5, o.z).setFriction(0.3), OBSTACLE);
    } else if (o.kind === 'log') {
      // Lies across half of the road, low enough to bump over.
      const lie = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 };
      const y = rotation(o.yaw, 0);
      const turn = { x: y.y * lie.z, y: y.y * lie.w, z: y.w * lie.z, w: y.w * lie.w };
      addFixed(RAPIER.ColliderDesc.cylinder(1.9, 0.3).setTranslation(o.x, o.y + 0.02, o.z).setRotation(turn).setFriction(0.6), SOLID);
    } else {
      addWedge(RAMP, o);
    }
  }
  for (const j of map.jumps) addWedge(JUMP, j);
  // Bridges: one solid block per piece of deck, with railings that keep vehicles on it.
  for (const bridge of map.bridges) {
    const line = map.deckLine(bridge);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], corners: number[] = [];
      for (const p of [a, b]) for (const [x, z] of [p.left, p.right]) corners.push(x, p.y, z, x, p.y - 0.9, z);
      const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(corners));
      if (desc) addFixed(desc.setFriction(0.7), SOLID);
      for (const side of [-1, 1]) {
        const o = side * (DECK_HALF + 0.12), ax = a.x + a.nx * o, az = a.z + a.nz * o, bx = b.x + b.nx * o, bz = b.z + b.nz * o, length = Math.hypot(bx - ax, bz - az);
        addFixed(RAPIER.ColliderDesc.cuboid(0.12, 0.75, length / 2 + 0.05).setTranslation((ax + bx) / 2, (a.y + b.y) / 2 + 0.6, (az + bz) / 2)
          .setRotation(rotation(Math.atan2(bx - ax, bz - az), Math.atan2(b.y - a.y, length))).setFriction(0.1), OBSTACLE);
      }
    }
  }
  for (const b of map.barriers) {
    addFixed(RAPIER.ColliderDesc.cuboid(0.1, 0.5, b.length / 2).setTranslation(b.x, b.y + 0.5, b.z).setRotation(rotation(b.yaw, b.pitch)).setFriction(0.1), OBSTACLE);
  }
  for (const h of map.huts) {
    addFixed(RAPIER.ColliderDesc.cuboid(2.6, 4, 2.6).setTranslation(h.x, map.def.sea!.level + 3, h.z).setRotation(rotation(h.yaw, 0)).setFriction(0.3), OBSTACLE);
  }
  for (const g of map.gates) {
    for (const side of [-1, 1]) {
      const x = g.x + g.tz * side * 7.6, z = g.z - g.tx * side * 7.6;
      addFixed(RAPIER.ColliderDesc.cylinder(3, 0.2).setTranslation(x, map.heightAt(x, z) + 2.5, z).setFriction(0.3), OBSTACLE);
    }
  }
  const edge = WORLD_SIZE / 2 - 6;
  for (const side of [-1, 1]) {
    addFixed(RAPIER.ColliderDesc.cuboid(1, 200, edge).setTranslation(side * edge, 0, 0), OBSTACLE);
    addFixed(RAPIER.ColliderDesc.cuboid(edge, 200, 1).setTranslation(0, 0, side * edge), OBSTACLE);
  }
  return world;
}
