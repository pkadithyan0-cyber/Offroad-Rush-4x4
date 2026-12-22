// Puts the landscape together: sky, light, ground, river, mountains, plants and rocks.
import * as THREE from 'three';
import { createRandom } from '@/shared/noise';
import type { World } from '@/shared/world';
import { scatterGrass, scatterSmall, type Layout, type Plant } from '@/shared/scatter';
import { loadModel, loadTexture } from './assets';
import { createPeaks, createTerrain, type GroundMaps } from './ground';
import { Crowd, matt, wind, type Placed } from './plants';
import type { Quality } from './quality';
import { createRiver } from './river';
import { createSea } from './sea';
import { createSky, sunDirection } from './sky';
import { LOOKS, modelsOf, type Growth, type Look } from './themes';

export interface SceneryFiles { look: Look; sky: THREE.Texture; maps: GroundMaps }

/** Downloads everything this map shows. */
export async function loadScenery(world: World, quality: Quality): Promise<SceneryFiles> {
  const look = LOOKS[world.def.theme], { land, road, rock } = look.ground, flat = { color: false };
  const file = (name: string) => `ground/${name}.webp`;
  const [sky, l, ln, r, rn, k, kn] = await Promise.all([
    loadTexture(`sky/${look.sky}${quality.detail ? '' : '-low'}.webp`, { mipmaps: false }),
    loadTexture(file(land)), loadTexture(file(`${land}-n`), flat), loadTexture(file(road)), loadTexture(file(`${road}-n`), flat), loadTexture(file(rock)), loadTexture(file(`${rock}-n`), flat),
    ...modelsOf(look).map((m) => loadModel(`nature/${m}`)),
  ] as [Promise<THREE.Texture>, Promise<THREE.Texture>, Promise<THREE.Texture>, Promise<THREE.Texture>, Promise<THREE.Texture>, Promise<THREE.Texture>, Promise<THREE.Texture>]);
  return { look, sky, maps: { land: l, landN: ln, road: r, roadN: rn, rock: k, rockN: kn } };
}

export function createScenery(scene: THREE.Scene, renderer: THREE.WebGLRenderer, world: World, layout: Layout, quality: Quality, { look, sky: picture, maps }: SceneryFiles) {
  const { def } = world, SUN = sunDirection(look, def.sky.sunDirection);
  const sky = createSky(renderer, picture, look, SUN, def.sky.haze);
  scene.add(sky.mesh);
  scene.fog = new THREE.Fog(sky.fog, ...look.fog);
  scene.environment = sky.light;
  scene.environmentIntensity = look.ambient;

  const sun = new THREE.DirectionalLight(def.sky.sun, def.sky.sunPower);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality.shadowMap);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 300 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.07;
  scene.add(sun, sun.target);

  const river = world.river ? createRiver(world) : null;
  scene.add(createTerrain(world, look, maps, quality), createPeaks(look, maps.rock, world));
  if (river) scene.add(river.mesh);
  const sea = def.sea ? createSea(world) : null;
  if (sea) scene.add(sea.group);

  // Sort every plant and rock by model, then draw each model's copies together.
  const crowds: Crowd[] = [], tones = new THREE.Color();
  const sorted = new Map<string, { growth: Growth; items: Placed[] }>();
  const place = (list: Growth[], pick: number, p: Omit<Placed, 'size' | 'tint'>, size: number, shade: number) => {
    const growth = list[Math.min(list.length - 1, Math.floor(pick * list.length))], key = `${growth.model} ${growth.node}`;
    if (!sorted.has(key)) sorted.set(key, { growth, items: [] });
    sorted.get(key)!.items.push({ ...p, size: size * growth.scale, tint: tones.set(growth.tint ?? '#ffffff').multiplyScalar(shade).clone() });
  };
  const flush = (options: ConstructorParameters<typeof Crowd>[3]) => {
    for (const { growth, items } of sorted.values()) crowds.push(new Crowd(growth.model, growth.node, items, options));
    sorted.clear();
  };
  for (const t of layout.trees) place(t.pine ? look.conifers : look.others, (t.tint * 7.31) % 1, t, t.scale, 0.8 + t.tint * 0.35);
  flush({ near: quality.trees * (look.dense ?? 1), far: 1000, shadow: true, sway: 0.012 });
  for (const r of layout.rocks) {
    const pick = (r.tint * 5.7) % 1;
    place(look.rocks, r.size > 0.8 ? pick * 0.66 : pick, { ...r, y: r.y - r.size * 0.62, tilt: (r.tint - 0.5) * 0.3 }, r.size * 1.16, 0.8 + r.tint * 0.35);
  }
  flush({ near: quality.trees * 2.2, shadow: true });
  const small = scatterSmall(world, Math.round(quality.undergrowth * look.undergrowth));
  for (const p of small) place(look.small, (p.tint * 11.3) % 1, p, p.scale, 0.75 + p.tint * 0.4);
  flush({ near: quality.grassDistance * (look.dense ?? 1), sway: 0.02 });
  for (const c of crowds) scene.add(c.group);

  const grass = createGrass(scatterGrass(world, Math.round(quality.grass * look.grass)), look);
  scene.add(...grass);

  const snapped = new THREE.Vector3();
  return {
    /** Keep the sky, shadows and nearby plants centred on the player. */
    update(focus: THREE.Vector3, camera: THREE.Camera, time: number) {
      river?.update(time);
      sea?.update(time);
      wind.value = time % 1000;
      sky.mesh.position.copy(camera.position);
      // Move the shadow area in steps so that shadow edges do not shimmer.
      snapped.copy(focus).divideScalar(4).round().multiplyScalar(4);
      sun.target.position.copy(snapped);
      sun.position.copy(snapped).addScaledVector(SUN, 150);
      for (const c of crowds) c.update(camera.position);
      for (const chunk of grass) {
        const s = chunk.boundingSphere!;
        chunk.visible = s.center.distanceTo(camera.position) - s.radius < quality.grassDistance;
      }
    },
  };
}

// ---------- Grass ----------
function tuft(look: Look) {
  const random = createRandom(5), position: number[] = [], normal: number[] = [], color: number[] = [], index: number[] = [];
  const low = new THREE.Color(look.blade[0]), high = new THREE.Color(look.blade[1]), middle = low.clone().lerp(high, 0.55);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.283 + random(), out = random() * 0.24, cos = Math.cos(a), sin = Math.sin(a);
    const x = cos * out, z = sin * out, wx = Math.cos(a + 1.5) * 0.026, wz = Math.sin(a + 1.5) * 0.026;
    const h = (0.26 + random() * 0.42) * look.bladeHeight, lean = 0.1 + random() * 0.28, o = position.length / 3;
    // Two steps and a tip, bending outward
    position.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x - wx * 0.75 + cos * lean * 0.3, h * 0.55, z - wz * 0.75 + sin * lean * 0.3, x + wx * 0.75 + cos * lean * 0.3, h * 0.55, z + wz * 0.75 + sin * lean * 0.3, x + cos * lean, h, z + sin * lean);
    for (let k = 0; k < 5; k++) { normal.push(cos * 0.25, 1, sin * 0.25); color.push(...(k < 2 ? low : k < 4 ? middle : high).toArray()); }
    index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}

function createGrass(items: Plant[], look: Look, cells = 14) {
  const geometry = tuft(look), material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float at = instanceMatrix[3].x * 0.24 + instanceMatrix[3].z * 0.19;
      transformed.xz += position.y * position.y * (sin(wind * 1.7 + at) + 0.4 * sin(wind * 4.1 + at * 3.0)) * 0.28;`);
    shader.fragmentShader = matt(shader.fragmentShader).replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  const areas = new Map<string, Plant[]>();
  for (const item of items) {
    const key = [item.x, item.z].map((v) => Math.floor((v / 500 + 0.5) * cells)).join();
    if (!areas.has(key)) areas.set(key, []);
    areas.get(key)!.push(item);
  }
  const o = new THREE.Object3D(), color = new THREE.Color();
  return [...areas.values()].map((list) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((item, i) => {
      o.position.set(item.x, item.y, item.z);
      o.rotation.y = item.yaw;
      o.scale.setScalar(item.scale);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, color.setScalar(0.7 + item.tint * 0.5));
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
  });
}
