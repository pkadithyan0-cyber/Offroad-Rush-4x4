// The sea: clear and green at the beach, deep blue further out, with foam that rolls up the sand.
import * as THREE from 'three';
import { smoothstep } from '@/shared/noise';
import type { World } from '@/shared/world';

export function createSea(world: World) {
  const { level } = world.def.sea!, far = [270, 310, 380, 500, 700, 1150];
  // Fine squares inside the map, larger and larger ones out to the horizon
  const lines = [...far.map((v) => -v).reverse(), ...Array.from({ length: 126 }, (_, i) => i * 4 - 250), ...far], row = lines.length;
  const position: number[] = [], depth: number[] = [], out: number[] = [], index: number[] = [];
  for (const x of lines) for (const z of lines) {
    const inside = Math.abs(x) <= 250 && Math.abs(z) <= 250;
    position.push(x, level, z);
    out.push(world.seaAt(x, z));
    depth.push(inside ? level - world.groundAt(x, z) : 4);
  }
  for (let i = 1; i < row; i++) for (let k = 1; k < row; k++) {
    const d = i * row + k, c = d - 1, b = d - row, a = b - 1;
    if (Math.max(out[a], out[b], out[c], out[d]) > -20) index.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setAttribute('deep', new THREE.Float32BufferAttribute(out.map((v) => smoothstep(0, 85, v)), 1));
  g.setIndex(index);

  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.14, transparent: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float time; attribute float depth, deep; varying float vDepth, vDeep; varying vec2 vAt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = position.xz; vDeep = deep;
        float swell = (sin(position.x * 0.09 + time * 0.9) + sin(position.z * 0.07 - time * 0.7)) * 0.16 * deep + sin(time * 0.55 + position.x * 0.015 + position.z * 0.02) * 0.1;
        transformed.y += swell; vDepth = depth + swell;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float time; varying float vDepth, vDeep; varying vec2 vAt;
        float wHash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float wNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
        }
        float waves(vec2 p) {
          return wNoise(p * 0.35 + time * vec2(0.35, 0.2)) + 0.6 * wNoise(p * 0.9 - time * vec2(0.3, 0.5)) + 0.25 * wNoise(p * 2.7 + time * vec2(0.9, -0.7));
        }`)
      .replace('#include <map_fragment>', `
        vec3 water = mix(vec3(0.10, 0.50, 0.46), vec3(0.015, 0.27, 0.36), smoothstep(0.3, 1.7, vDepth));
        water = mix(water, vec3(0.006, 0.085, 0.19), vDeep);
        float churn = wNoise(vAt * 0.8 + time * 0.3) * 0.6 + wNoise(vAt * 2.3 - time * 0.4) * 0.4;
        // The waterline, and two lines of breakers that travel to the beach
        float edge = 1.0 - smoothstep(0.02, 0.22 + churn * 0.2, vDepth);
        float roll = fract(vDepth * 0.95 + time * 0.09 + wNoise(vAt * 0.06) * 0.5);
        float breaker = smoothstep(0.80, 0.97, roll) * (1.0 - smoothstep(0.97, 1.0, roll)) * smoothstep(0.1, 0.3, vDepth) * (1.0 - smoothstep(1.2, 1.65, vDepth));
        float caps = smoothstep(0.80, 0.92, wNoise(vAt * vec2(0.11, 0.2) + time * vec2(0.12, 0.05)) * 0.72 + churn * 0.36) * vDeep * 0.6;
        float foam = clamp(max(max(edge, breaker * 1.5) * smoothstep(0.3, 0.62, churn + 0.12), caps), 0.0, 1.0);
        diffuseColor.rgb = mix(water, vec3(0.93, 0.97, 0.97), foam);
        diffuseColor.a = max(smoothstep(0.0, 0.12, vDepth) * mix(0.62, 0.9, smoothstep(0.2, 1.6, vDepth)), smoothstep(0.1, 0.4, vDeep));
        diffuseColor.a = max(diffuseColor.a, foam * smoothstep(-0.02, 0.06, vDepth) * 0.9);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.14, 0.8, foam);')
      .replace('#include <normal_fragment_maps>', `
        // Ripples fade with distance, where they would only flicker.
        float calm = 1.0 / (1.0 + length(vViewPosition) * 0.014), w0 = waves(vAt), wx = waves(vAt + vec2(0.3, 0.0)), wz = waves(vAt + vec2(0.0, 0.3));
        normal = normalize((viewMatrix * vec4(normalize(vec3((w0 - wx) * 0.8 * calm, 1.0, (w0 - wz) * 0.8 * calm)), 0.0)).xyz);`);
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  const group = new THREE.Group().add(mesh), boats = createBoats(world);
  group.add(...boats);
  return {
    group,
    update(t: number) {
      time.value = t % 3600;
      boats.forEach((b, i) => { b.position.y = level + Math.sin(t * 0.8 + i) * 0.25; b.rotation.z = Math.sin(t * 0.6 + i * 2) * 0.05; b.translateZ(0.012); });
    },
  };
}

/** Sailing boats out at sea, beyond the edge of the map. */
function createBoats(world: World) {
  const sail = (height: number, width: number) => new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(width, 0), new THREE.Vector2(0, height)])).rotateY(-Math.PI / 2);
  const hull = new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: 0.5 }), colours = ['#ff5a3c', '#ffffff', '#ffb52e', '#2fa8d8', '#ffffff'];
  const hulls = new THREE.CylinderGeometry(1.5, 0.9, 9, 8).rotateX(Math.PI / 2).scale(1, 0.75, 1), mast = new THREE.CylinderGeometry(0.1, 0.12, 13, 6).translate(0, 7, 0.4);
  return colours.map((colour, i) => {
    const b = new THREE.Group(), [nx, nz, offset] = world.def.sea!.coasts[i % world.def.sea!.coasts.length], o = offset + 130 + i * 45, along = (i - 2) * 85;
    const cloth = new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide, roughness: 0.9 });
    b.add(new THREE.Mesh(hulls, hull), new THREE.Mesh(mast, hull), new THREE.Mesh(sail(11, 5).translate(0, 1.7, 0.1), cloth), new THREE.Mesh(sail(9, -4).translate(0, 1.7, 0.7), cloth));
    b.position.set(nx * o + nz * along, 0, nz * o + nx * along);
    b.rotation.y = i * 1.3;
    return b;
  });
}
