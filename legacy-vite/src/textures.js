// All textures are painted in code, so there are no image files to download.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { createRandom } from './noise.js';
import { track, WORLD_SIZE, ROAD_HALF_WIDTH } from './world.js';

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

/** A square texture that repeats without visible seams. */
function tile(size, base, seed, paint) {
  const [c, ctx] = canvas(size);
  const random = createRandom(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // Draw each mark again on the far side when it crosses an edge.
  const mark = (x, y, reach, draw) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const px = x + ox, py = y + oy;
      if (px < -reach || py < -reach || px > size + reach || py > size + reach) continue;
      ctx.save();
      ctx.translate(px, py);
      draw(ctx);
      ctx.restore();
    }
  };
  paint(random, mark, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const blob = (rx, ry, angle, fill) => (ctx) => {
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, 6.3);
  ctx.fill();
};

export const grassTexture = () => tile(512, '#5b7434', 1, (rnd, mark, s) => {
  for (let i = 0; i < 260; i++) {
    const r = 14 + rnd() * 34;
    mark(rnd() * s, rnd() * s, r, blob(r, r * 0.7, rnd() * 3, rnd() < 0.5 ? 'rgba(48,66,24,.13)' : 'rgba(140,146,66,.11)'));
  }
  for (let i = 0; i < 9000; i++) {
    const len = 5 + rnd() * 11, a = rnd() * 6.3;
    const color = `hsla(${72 + rnd() * 28},${32 + rnd() * 24}%,${20 + rnd() * 30}%,.6)`;
    mark(rnd() * s, rnd() * s, len, (ctx) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.stroke();
    });
  }
});

export const mudTexture = () => tile(512, '#73502f', 2, (rnd, mark, s) => {
  for (let i = 0; i < 420; i++) {
    const r = 8 + rnd() * 38;
    mark(rnd() * s, rnd() * s, r, blob(r, r * (0.4 + rnd() * 0.5), rnd() * 3, rnd() < 0.55 ? 'rgba(52,32,16,.15)' : 'rgba(158,118,76,.12)'));
  }
  for (let i = 0; i < 2600; i++) {
    const r = 0.8 + rnd() ** 4 * 6;
    const x = rnd() * s, y = rnd() * s, a = rnd() * 3, light = 25 + rnd() * 27;
    mark(x + r * 0.4, y + r * 0.5, r * 2, blob(r * 1.1, r * 0.9, a, 'rgba(30,18,9,.5)'));
    mark(x, y, r * 2, blob(r, r * 0.75, a, `hsl(${24 + rnd() * 12},${16 + rnd() * 22}%,${light}%)`));
  }
});

export const rockTexture = () => tile(512, '#77736b', 3, (rnd, mark, s) => {
  for (let i = 0; i < 700; i++) {
    const r = 6 + rnd() * 44;
    mark(rnd() * s, rnd() * s, r, blob(r, r * (0.15 + rnd() * 0.4), 0.3 + rnd() * 0.5, rnd() < 0.5 ? 'rgba(44,42,40,.15)' : 'rgba(178,172,158,.13)'));
  }
  for (let i = 0; i < 90; i++) {
    const pts = [[0, 0]];
    for (let k = 0; k < 6; k++) pts.push([pts[k][0] + 6 + rnd() * 16, pts[k][1] + (rnd() - 0.35) * 18]);
    mark(rnd() * s, rnd() * s, 140, (ctx) => {
      ctx.strokeStyle = 'rgba(32,30,29,.45)';
      ctx.lineWidth = 1 + (pts[1][0] % 2);
      ctx.beginPath();
      pts.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.stroke();
    });
  }
});

/** Map of the whole world. Red = road, green = tyre ruts, blue = puddles. */
export function roadMaskTexture(size) {
  const [c, ctx] = canvas(size);
  const scale = size / WORLD_SIZE;
  const { points } = track, n = points.length;
  const toMap = (v) => (v + WORLD_SIZE / 2) * scale;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';

  const line = (offset, wander, width, color) => {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = points[i % n], q = points[(i + 1) % n];
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const o = offset + Math.sin((i / n) * 6.2832 * wander + offset * 5) * 0.5;
      ctx.lineTo(toMap(p.x - ((q.z - p.z) / len) * o), toMap(p.z + ((q.x - p.x) / len) * o));
    }
    ctx.lineWidth = width * scale;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  // Many thin layers give a soft road edge.
  for (let i = 0; i < 12; i++) line(0, 0, ROAD_HALF_WIDTH * 2 * (0.76 + i * 0.045), 'rgb(22,0,0)');
  for (const [offset, wander] of [[-2.6, 9], [-1, 9], [1.2, 13], [2.8, 13], [0.1, 21]]) {
    line(offset, wander, 0.95, 'rgb(0,60,0)');
    line(offset, wander, 0.5, 'rgb(0,90,0)');
  }
  const rnd = createRandom(12);
  for (let i = 0; i < 75; i++) {
    const p = points[Math.floor(rnd() * n)];
    const x = toMap(p.x + (rnd() - 0.5) * 7), y = toMap(p.z + (rnd() - 0.5) * 7), r = (1 + rnd() * 2.1) * scale;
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
