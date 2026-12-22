// Decides where trees, rocks and grass go. Used by both graphics and physics.
import { createRandom, noise2, lerp } from './noise.js';
import { heightAt, roadDistanceAt, slopeAt, ROAD_HALF_WIDTH } from './world.js';

export function scatterScenery() {
  const random = createRandom(4041);
  const trees = [], rocks = [];

  const spot = (minRoad, maxRadius = 236) => {
    const a = random() * Math.PI * 2, r = Math.sqrt(random()) * maxRadius;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    return roadDistanceAt(x, z) > ROAD_HALF_WIDTH + minRoad ? { x, z } : null;
  };

  for (let tries = 0; tries < 9000 && trees.length < 950; tries++) {
    const p = spot(4);
    if (!p || slopeAt(p.x, p.z) > 0.95) continue;
    if (noise2(p.x * 0.028 + 3, p.z * 0.028) + random() * 0.9 < 0.25) continue; // groves and clearings
    if (trees.some((t) => (t.x - p.x) ** 2 + (t.z - p.z) ** 2 < 9)) continue;
    trees.push({
      ...p, y: heightAt(p.x, p.z) - 0.15,
      pine: random() < 0.74,
      scale: lerp(0.75, 1.5, random()),
      yaw: random() * 6.283, tint: random(),
    });
  }

  for (let tries = 0; tries < 4000 && rocks.length < 420; tries++) {
    const p = spot(2);
    if (!p) continue;
    const size = 0.3 + random() ** 4 * 2.6;
    if (roadDistanceAt(p.x, p.z) < ROAD_HALF_WIDTH + 1.5 + size) continue;
    rocks.push({
      ...p, y: heightAt(p.x, p.z) + size * 0.15,
      size, yaw: random() * 6.283, tint: random(),
    });
  }
  return { trees, rocks };
}

export function scatterGrass(count) {
  const random = createRandom(77);
  const grass = [];
  for (let tries = 0; tries < count * 12 && grass.length < count; tries++) {
    const x = (random() - 0.5) * 400, z = (random() - 0.5) * 400;
    const d = roadDistanceAt(x, z);
    // Thickest beside the road, where the player can see it.
    if (d < ROAD_HALF_WIDTH + 0.4 || random() < (d - 14) / 45 || slopeAt(x, z) > 0.75) continue;
    grass.push({ x, z, y: heightAt(x, z) - 0.05, scale: lerp(0.6, 1.4, random()), yaw: random() * 6.283, tint: random() });
  }
  return grass;
}
