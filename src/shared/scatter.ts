// Decides where trees, rocks and grass go. Used by both graphics and physics.
import { createRandom, noise2, lerp } from './noise';
import type { Theme } from './tracks';
import { PATH_HALF_WIDTH, ROAD_HALF_WIDTH, type World } from './world';

export interface Plant { x: number; y: number; z: number; yaw: number; tint: number; scale: number }
export interface Tree extends Plant { pine: boolean; /** Radius of the solid trunk. */ trunk: number }
export interface Rock { x: number; y: number; z: number; yaw: number; tint: number; size: number }
export interface Layout { trees: Tree[]; rocks: Rock[] }

const TRUNK: Record<Theme, [number, number]> = { mountain: [0.24, 0.24], forest: [0.26, 0.55], desert: [0.22, 0.3], rock: [0.2, 0.2], jungle: [0.5, 0.22] };

/** On a shortcut, or in the sea. */
const blocked = (world: World, x: number, z: number) => (world.shortcuts.length > 0 && world.pathDistanceAt(x, z) < PATH_HALF_WIDTH + 2) || (!!world.def.sea && world.seaAt(x, z) > -11);

export function scatterScenery(world: World): Layout {
  const random = createRandom(4041 + world.def.seed);
  const trees: Tree[] = [], rocks: Rock[] = [];
  const half = world.river?.half ?? 0, { theme } = world.def;

  const spot = (minRoad: number, minRiver: number, maxRadius = 236) => {
    const a = random() * Math.PI * 2, r = Math.sqrt(random()) * maxRadius;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    return !blocked(world, x, z) && world.roadDistanceAt(x, z) > ROAD_HALF_WIDTH + minRoad && world.riverDistanceAt(x, z) > half + minRiver ? { x, z } : null;
  };

  for (let tries = 0; tries < 9000 && trees.length < world.def.trees; tries++) {
    const p = spot(4, 3);
    if (!p || world.slopeAt(p.x, p.z) > 0.95) continue;
    if (noise2(p.x * 0.028 + 3, p.z * 0.028) + random() * 0.9 < (theme === 'jungle' ? 0.05 : theme === 'desert' ? 0.5 : 0.25)) continue; // groves and clearings
    if (trees.some((t) => (t.x - p.x) ** 2 + (t.z - p.z) ** 2 < 9)) continue;
    const pine = random() < 0.74, scale = lerp(0.75, 1.5, random());
    trees.push({
      ...p, y: world.heightAt(p.x, p.z) - 0.15,
      pine, scale, trunk: TRUNK[theme][pine ? 0 : 1] * scale,
      yaw: random() * 6.283, tint: random(),
    });
  }

  for (let tries = 0; tries < 4000 && rocks.length < (theme === 'rock' ? 620 : theme === 'desert' ? 230 : theme === 'jungle' ? 260 : 420); tries++) {
    const p = spot(2, -4);
    if (!p || world.slopeAt(p.x, p.z) > 0.8) continue;
    const size = 0.3 + random() ** 4 * 2.6;
    if (world.roadDistanceAt(p.x, p.z) < ROAD_HALF_WIDTH + 1.5 + size) continue;
    rocks.push({ ...p, y: world.heightAt(p.x, p.z) + size * 0.15, size, yaw: random() * 6.283, tint: random() });
  }
  return { trees, rocks };
}

export const scatterGrass = (world: World, count: number) => scatterBeside(world, count, 77, 0.4, 45);
/** Ferns, bushes and other small plants. */
export const scatterSmall = (world: World, count: number) => scatterBeside(world, count, 505, 1.6, 60);

function scatterBeside(world: World, count: number, seed: number, gap: number, spread: number): Plant[] {
  const random = createRandom(seed);
  const grass: Plant[] = [];
  for (let tries = 0; tries < count * 12 && grass.length < count; tries++) {
    const x = (random() - 0.5) * 400, z = (random() - 0.5) * 400;
    const d = world.roadDistanceAt(x, z);
    // Thickest beside the road, where the player can see it.
    if (d < ROAD_HALF_WIDTH + gap || random() < (d - 14) / spread || world.slopeAt(x, z) > 0.75) continue;
    if (blocked(world, x, z)) continue;
    if (world.riverDistanceAt(x, z) < (world.river?.half ?? 0) + 0.5) continue;
    grass.push({ x, z, y: world.heightAt(x, z) - 0.05, scale: lerp(0.6, 1.4, random()), yaw: random() * 6.283, tint: random() });
  }
  return grass;
}
