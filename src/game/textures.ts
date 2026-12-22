// Paints the map of the road that the ground shader reads.
import { CanvasTexture } from 'three';
import { createRandom } from '@/shared/noise';
import { PATH_HALF_WIDTH, ROAD_HALF_WIDTH, WORLD_SIZE, type World } from '@/shared/world';

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

/** Map of the whole world. Red = road, green = tyre ruts, blue = puddles. */
export function roadMaskTexture(world: World, size: number) {
  const [c, ctx] = canvas(size);
  const scale = size / WORLD_SIZE;
  const { points } = world, n = points.length;
  const toMap = (v: number) => (v + WORLD_SIZE / 2) * scale;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';

  const line = (offset: number, wander: number, width: number, color: string) => {
    ctx.beginPath();
    let open = false;
    for (let i = 0; i <= n; i++) {
      if (world.nearBridge(i % n, -3)) { open = false; continue; } // the road is up on the deck
      const p = points[i % n], q = points[(i + 1) % n];
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const o = offset + Math.sin((i / n) * 6.2832 * wander + offset * 5) * 0.5;
      ctx[open ? 'lineTo' : 'moveTo'](toMap(p.x - ((q.z - p.z) / len) * o), toMap(p.z + ((q.x - p.x) / len) * o));
      open = true;
    }
    ctx.lineWidth = width * scale;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  // Many thin layers give a soft road edge.
  for (let i = 0; i < 12; i++) line(0, 0, ROAD_HALF_WIDTH * 2 * (0.76 + i * 0.045), 'rgb(22,0,0)');
  // Shortcuts are narrower and fainter, with two wheel tracks.
  ctx.globalCompositeOperation = 'lighten';
  for (const { points: path } of world.shortcuts) {
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      for (const p of path) ctx.lineTo(toMap(p.x), toMap(p.z));
      ctx.lineWidth = PATH_HALF_WIDTH * 2 * (1.15 - i * 0.07) * scale;
      ctx.strokeStyle = `rgb(${40 + i * 15},0,0)`;
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const { points: path } of world.shortcuts) for (const o of [-0.9, 0.9]) {
    ctx.beginPath();
    path.slice(4, -4).forEach((p, i) => { const q = path[i + 5]; const l = Math.hypot(q.x - p.x, q.z - p.z); ctx.lineTo(toMap(p.x - ((q.z - p.z) / l) * o), toMap(p.z + ((q.x - p.x) / l) * o)); });
    ctx.lineWidth = 0.7 * scale; ctx.strokeStyle = 'rgb(0,110,0)'; ctx.stroke();
  }
  for (const [offset, wander] of [[-2.6, 9], [-1, 9], [1.2, 13], [2.8, 13], [0.1, 21]]) {
    line(offset, wander, 0.95, 'rgb(0,60,0)');
    line(offset, wander, 0.5, 'rgb(0,90,0)');
  }
  const rnd = createRandom(12);
  const spots = Array.from({ length: 75 }, () => ({ at: Math.floor(rnd() * n), spread: 7, radius: 1 + rnd() * 2.1 }));
  // Deep mud: the road is mostly covered in standing water.
  for (const [from, to] of world.def.bogs) {
    for (let i = from * n; i < to * n; i += 0.45) spots.push({ at: Math.floor(i) % n, spread: 10.5, radius: 1 + rnd() * 1.7 });
  }
  for (const { at, spread, radius } of spots) {
    if (world.nearBridge(at, 6)) continue;
    const p = points[at];
    const x = toMap(p.x + (rnd() - 0.5) * spread), y = toMap(p.z + (rnd() - 0.5) * spread), r = radius * scale;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgb(0,0,255)');
    g.addColorStop(0.55, 'rgb(0,0,190)');
    g.addColorStop(1, 'rgb(0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}
