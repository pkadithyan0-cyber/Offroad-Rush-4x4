// Dust, mud and water thrown up by the wheels.
import * as THREE from 'three';
import type { Surface } from './vehicle';

interface Look { color: string; /** first size and growth per second, in metres */ size: number; grow: number; life: number; up: number; /** speed away from the vehicle */ out: number; alpha: number; /** falls like a drop instead of hanging in the air */ heavy: boolean; /** how many per metre driven */ rate: number }
const LOOK: Record<Surface, Look[]> = {
  road: [{ color: '#b59a76', size: 0.7, grow: 1.7, life: 1.6, up: 0.9, out: 0.5, alpha: 0.5, heavy: false, rate: 2.6 }, { color: '#5b4229', size: 0.24, grow: 0, life: 0.5, up: 2.2, out: 0.8, alpha: 0.8, heavy: true, rate: 0.8 }],
  grass: [{ color: '#8d8460', size: 0.5, grow: 1.1, life: 1, up: 0.7, out: 0.5, alpha: 0.34, heavy: false, rate: 1.7 }, { color: '#4f5a2c', size: 0.22, grow: 0, life: 0.5, up: 2.4, out: 0.8, alpha: 0.85, heavy: true, rate: 0.9 }],
  sand: [{ color: '#ecd0a4', size: 0.9, grow: 2.2, life: 2, up: 1.3, out: 0.7, alpha: 0.62, heavy: false, rate: 3.4 }, { color: '#c99b62', size: 0.4, grow: 0.5, life: 0.55, up: 2.3, out: 1, alpha: 0.6, heavy: true, rate: 1.4 }],
  rock: [{ color: '#b3a995', size: 0.5, grow: 1.3, life: 1.2, up: 0.7, out: 0.4, alpha: 0.42, heavy: false, rate: 2.2 }, { color: '#6f675b', size: 0.18, grow: 0, life: 0.45, up: 2, out: 0.8, alpha: 0.85, heavy: true, rate: 0.6 }],
  bog: [{ color: '#6b4a2a', size: 0.7, grow: 0.6, life: 0.95, up: 5.2, out: 2.6, alpha: 0.95, heavy: true, rate: 6 }, { color: '#7a5c3a', size: 0.6, grow: 1.4, life: 0.5, up: 1.7, out: 1.6, alpha: 0.4, heavy: false, rate: 2.4 }],
  water: [{ color: '#eaf3f3', size: 1.3, grow: 1.8, life: 1, up: 5.4, out: 3.8, alpha: 1, heavy: true, rate: 6.5 }, { color: '#dfeaea', size: 0.9, grow: 2.4, life: 0.75, up: 2.2, out: 2.6, alpha: 0.42, heavy: false, rate: 3 }],
};

/** Four pictures in one: three ragged clouds and one splatter of drops. */
function drawShapes() {
  const size = 128, canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = canvas.height = size * 2;
  const blob = (x: number, y: number, r: number, a: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgb(255 255 255 / ${a})`);
    g.addColorStop(0.5, `rgb(255 255 255 / ${a * 0.45})`);
    g.addColorStop(1, 'rgb(255 255 255 / 0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let k = 0; k < 4; k++) {
    const cx = (k % 2 + 0.5) * size, cy = (Math.floor(k / 2) + 0.5) * size, drops = k === 3;
    for (let i = 0; i < (drops ? 46 : 30); i++) {
      const a = Math.random() * 6.283, d = Math.random() ** (drops ? 0.8 : 0.6) * size * (drops ? 0.44 : 0.27), r = drops ? 1.5 + Math.random() ** 3 * 11 : size * (0.09 + Math.random() * 0.13);
      blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.min(r, size * 0.49 - d), drops ? 1 : 0.34);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

export class Effects {
  readonly points: THREE.Points;
  private next = 0;
  private readonly velocity: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly grow: Float32Array;
  private readonly heavy: Uint8Array;
  private readonly alpha: Float32Array;
  private readonly due = [0, 0];
  private readonly geometry = new THREE.BufferGeometry();
  private readonly color = new THREE.Color();

  constructor(private readonly count: number) {
    this.velocity = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(1);
    this.life = new Float32Array(count).fill(1);
    this.grow = new Float32Array(count);
    this.heavy = new Uint8Array(count);
    this.alpha = new Float32Array(count);
    for (const [name, n] of [['position', 3], ['color', 3], ['look', 4]] as const) this.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { scale: { value: 600 }, shapes: { value: drawShapes() } },
      vertexShader: `
        attribute vec3 color; attribute vec4 look; uniform float scale; // look: size, alpha, picture, turn
        varying vec3 vColor; varying float vAlpha; varying vec2 vCell; varying vec2 vTurn;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vColor = color; vAlpha = look.y * smoothstep(0.6, 3.5, -p.z); // never a wall of dust right before the lens
          vCell = vec2(mod(look.z, 2.0), floor(look.z / 2.0)); vTurn = vec2(cos(look.w), sin(look.w));
          p.z += min(look.x * 0.6, 1.2); // a little nearer, so that the ground does not slice it
          gl_Position = look.y < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * p;
          gl_PointSize = min(look.x * scale / max(-p.z, 0.5), 420.0);
        }`,
      fragmentShader: `
        uniform sampler2D shapes;
        varying vec3 vColor; varying float vAlpha; varying vec2 vCell; varying vec2 vTurn;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          c = vec2(c.x * vTurn.x - c.y * vTurn.y, c.x * vTurn.y + c.y * vTurn.x);
          if (max(abs(c.x), abs(c.y)) > 0.49) discard;
          float a = texture2D(shapes, (vCell + c + 0.5) * 0.5).a * vAlpha;
          if (a < 0.008) discard;
          gl_FragColor = vec4(vColor, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(this.geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  setHeight(pixels: number) { (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = pixels * 0.85; }

  /** Drives the wheels over `metres` of ground. `wheel` puts a wheel's lowest point and outward direction in the two vectors, or returns false. */
  drive(surface: Surface, metres: number, vx: number, vz: number, wheel: (at: THREE.Vector3, out: THREE.Vector3) => boolean) {
    const fast = Math.min(1, Math.hypot(vx, vz) / 16);
    LOOK[surface].forEach((look, kind) => {
      this.due[kind] = Math.min(12, this.due[kind] + metres * look.rate * (this.count / 420));
      for (; this.due[kind] > 1; this.due[kind]--) if (wheel(from, away)) this.puff(look, fast, vx, vz);
    });
  }

  private puff(look: Look, fast: number, vx: number, vz: number) {
    const i = this.next = (this.next + 1) % this.count, r = Math.random, { position, color, look: shape } = this.geometry.attributes;
    position.setXYZ(i, from.x + (r() - 0.5) * 0.35, from.y + 0.08, from.z + (r() - 0.5) * 0.35);
    const out = look.out * (0.3 + r()) * (0.4 + fast), wild = look.out * 0.7, carried = look.heavy ? 0.45 : 0.16;
    this.velocity.set([vx * carried + away.x * out + (r() - 0.5) * wild, look.up * (0.35 + r() * 0.75) * (0.4 + fast * 0.6), vz * carried + away.z * out + (r() - 0.5) * wild], i * 3);
    this.age[i] = 0;
    this.life[i] = look.life * (0.7 + r() * 0.6);
    this.grow[i] = look.grow;
    this.heavy[i] = look.heavy ? 1 : 0;
    this.alpha[i] = look.alpha * (0.35 + fast * 0.65);
    this.color.set(look.color).multiplyScalar(0.85 + r() * 0.3).toArray(color.array as Float32Array, i * 3);
    shape.setXYZW(i, look.size * (0.7 + r() * 0.6), 0, look.heavy ? 3 : Math.floor(r() * 3), r() * 6.283);
    color.needsUpdate = true;
  }

  update(dt: number) {
    const p = this.geometry.attributes.position.array as Float32Array, look = this.geometry.attributes.look.array as Float32Array, still = Math.exp(-1.6 * dt);
    for (let i = 0; i < this.count; i++) {
      if (this.age[i] >= this.life[i]) { look[i * 4 + 1] = 0; continue; }
      this.age[i] += dt;
      if (this.heavy[i]) this.velocity[i * 3 + 1] -= 9.8 * dt;
      else for (let k = 0; k < 3; k++) this.velocity[i * 3 + k] *= still; // the air slows dust down
      look[i * 4] += dt * this.grow[i];
      for (let k = 0; k < 3; k++) p[i * 3 + k] += this.velocity[i * 3 + k] * dt;
      const t = Math.min(1, this.age[i] / this.life[i]);
      look[i * 4 + 1] = this.alpha[i] * Math.min(1, t * 9) * (1 - t);
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.look.needsUpdate = true;
  }
}
const from = new THREE.Vector3(), away = new THREE.Vector3();
