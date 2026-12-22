// Rapier world: solid ground, trees, rocks and the edge of the map.
import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD_SIZE, CELLS, ground } from './world.js';

export const STEP = 1 / 60;

// Collision groups: the high 16 bits say what I am, the low 16 bits say what I touch.
const SOLID = 0x0001, OBSTACLE = 0x0002;
export const WHEEL_RAYS = (0xffff << 16 | SOLID) >>> 0; // wheels roll on ground and rocks, not up trees
const groups = (me) => (me << 16 | 0xffff) >>> 0;

export async function createPhysics({ trees, rocks }) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  const addFixed = (desc, me) => world.createCollider(desc.setCollisionGroups(groups(me)));

  addFixed(
    RAPIER.ColliderDesc.heightfield(CELLS, CELLS, ground.heights, { x: WORLD_SIZE, y: 1, z: WORLD_SIZE }).setFriction(0.7),
    SOLID,
  );
  for (const t of trees) {
    addFixed(RAPIER.ColliderDesc.cylinder(2, 0.26 * t.scale).setTranslation(t.x, t.y + 2, t.z).setFriction(0.3), OBSTACLE);
  }
  for (const r of rocks) {
    if (r.size > 0.45) addFixed(RAPIER.ColliderDesc.ball(r.size * 0.86).setTranslation(r.x, r.y, r.z).setFriction(0.5), SOLID);
  }
  const edge = WORLD_SIZE / 2 - 6;
  for (const side of [-1, 1]) {
    addFixed(RAPIER.ColliderDesc.cuboid(1, 200, edge).setTranslation(side * edge, 0, 0), OBSTACLE);
    addFixed(RAPIER.ColliderDesc.cuboid(edge, 200, 1).setTranslation(0, 0, side * edge), OBSTACLE);
  }
  return world;
}
