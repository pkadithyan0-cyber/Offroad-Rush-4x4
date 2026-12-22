// The river surface: a ribbon along the river, clear at the edges and rippling with the flow.
import * as THREE from 'three';
import type { World } from '@/shared/world';

export function createRiver(world: World) {
  const { points, half } = world.river!, across = 10, reach = half + 2.4;
  const position: number[] = [], uv: number[] = [], depth: number[] = [], index: number[] = [];
  let along = 0;
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z), nx = (b.z - a.z) / length, nz = -(b.x - a.x) / length;
    if (i) along += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
    for (let k = 0; k <= across; k++) {
      const o = (k / across) * 2 - 1, x = p.x + nx * o * reach, z = p.z + nz * o * reach;
      position.push(x, p.y, z);
      uv.push(o * reach, along);
      depth.push(p.y - world.groundAt(x, z));
      if (i && k) {
        const c = i * (across + 1) + k, d = c - across - 1;
        index.push(d - 1, c - 1, d, d, c - 1, c);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(points.flatMap(() => Array.from({ length: across + 1 }, () => [0, 1, 0]).flat()), 3));
  g.setAttribute('flow', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);

  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: world.def.water, roughness: 0.12, transparent: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 flow; attribute float depth; varying vec2 vFlow; varying float vDepth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = flow; vDepth = depth;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float time; varying vec2 vFlow; varying float vDepth;
        float wHash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float wNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
        }
        float ripple(vec2 p) {
          return wNoise(p * vec2(1.5, 0.7) - vec2(0.0, time * 1.5)) + 0.5 * wNoise(p * vec2(3.4, 2.1) - vec2(time * 0.4, time * 2.6));
        }`)
      .replace('#include <map_fragment>', `
        float foam = smoothstep(0.62, 0.95, wNoise(vFlow * vec2(1.9, 0.8) - vec2(0.0, time * 1.3)) * 0.75 + (1.0 - smoothstep(0.0, 0.4, vDepth)) * 0.42);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.8, 0.76), foam * 0.55);
        diffuseColor.a = smoothstep(-0.02, 0.22, vDepth) * mix(0.66, 0.93, smoothstep(0.3, 1.3, vDepth));`)
      .replace('#include <normal_fragment_maps>', `
        float w0 = ripple(vFlow), wx = ripple(vFlow + vec2(0.12, 0.0)), wz = ripple(vFlow + vec2(0.0, 0.12));
        normal = normalize((viewMatrix * vec4(normalize(vec3((w0 - wx) * 0.34, 1.0, (w0 - wz) * 0.34)), 0.0)).xyz);`);
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return { mesh, update: (t: number) => { time.value = t % 1000; } };
}
