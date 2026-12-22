// The ground: photographed soil, plants and rock, blended by a map of the road and by slope.
import * as THREE from 'three';
import { fbm, noise2, smoothstep } from '@/shared/noise';
import { CELL, CELLS, WORLD_SIZE, type World } from '@/shared/world';
import type { Quality } from './quality';
import { roadMaskTexture } from './textures';
import type { Look } from './themes';

export interface GroundMaps { land: THREE.Texture; landN: THREE.Texture; road: THREE.Texture; roadN: THREE.Texture; rock: THREE.Texture; rockN: THREE.Texture }
const color = (c: string, lift = 1) => ({ value: new THREE.Color(c).multiplyScalar(lift) });

export function createTerrain(world: World, look: Look, maps: GroundMaps, quality: Quality) {
  const row = CELLS + 1;
  const position = new Float32Array(row * row * 3);
  for (let ix = 0; ix < row; ix++) {
    for (let iz = 0; iz < row; iz++) {
      const i = ix * row + iz;
      position.set([ix * CELL - WORLD_SIZE / 2, world.heights[i], iz * CELL - WORLD_SIZE / 2], i * 3);
    }
  }
  // How far each place is above the river, so that the banks can be wet.
  const above = new Float32Array(row * row).fill(9);
  if (world.river) {
    for (let i = 0; i < above.length; i++) {
      const x = position[i * 3], z = position[i * 3 + 2];
      let best = Infinity, level = 0;
      for (const p of world.river.points) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; level = p.y; } }
      if (best < (world.river.half + 14) ** 2) above[i] = position[i * 3 + 1] - level;
    }
  }

  if (world.def.sea) for (let i = 0; i < above.length; i++) if (world.seaAt(position[i * 3], position[i * 3 + 2]) > -30) above[i] = position[i * 3 + 1] - world.def.sea.level;

  const { ground } = look, material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      landMap: { value: maps.land }, landNormal: { value: maps.landN }, roadMap: { value: maps.road }, roadNormal: { value: maps.roadN }, rockMap: { value: maps.rock }, rockNormal: { value: maps.rockN },
      roadMask: { value: roadMaskTexture(world, quality.roadMask) },
      landTint: color(ground.landTint, ground.lift?.[0]), roadTint: color(ground.roadTint, ground.lift?.[1]), rockTint: color(ground.rockTint),
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float above; varying vec3 vGround; varying vec3 vUp; varying float vAbove;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position; vUp = normal; vAbove = above;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${quality.detail ? '#define DETAIL' : ''}
        uniform sampler2D landMap, landNormal, roadMap, roadNormal, rockMap, rockNormal, roadMask;
        uniform vec3 landTint, roadTint, rockTint;
        varying vec3 vGround; varying vec3 vUp; varying float vAbove;
        float wetness = 0.0, rutDepth = 0.0, roadPart = 0.0, rockPart = 0.0, swap = 0.0;
        vec2 landUv, roadUv, rockUv;
        // Two copies at different sizes and angles, swapped in patches, so that no pattern repeats.
        vec2 turned(vec2 p) { return vec2(p.x * 0.63 - p.y * 0.42, p.x * 0.42 + p.y * 0.63) + 0.37; }
        vec3 both(sampler2D m, vec2 uv) {
          #ifdef DETAIL
            return mix(texture2D(m, uv).rgb, texture2D(m, turned(uv)).rgb, swap);
          #else
            return texture2D(m, uv).rgb;
          #endif
        }`)
      .replace('#include <map_fragment>', `
        vec2 g = vGround.xz;
        vec3 mask = texture2D(roadMask, g / ${WORLD_SIZE.toFixed(1)} + 0.5).rgb;
        landUv = g / ${ground.landSize.toFixed(1)}; roadUv = g / ${ground.roadSize.toFixed(1)};
        rockUv = vec2(g.x + g.y * 0.6, vGround.y * 1.25 + g.y * 0.35) / 7.0;
        float broad = texture2D(landMap, g * 0.013).g, broad2 = texture2D(roadMap, g.yx * 0.0093).g;
        swap = smoothstep(0.35, 0.65, fract(broad * 3.1 + broad2 * 2.3));
        vec3 land = both(landMap, landUv) * landTint, soil = both(roadMap, roadUv) * roadTint, rock = both(rockMap, rockUv) * rockTint;
        // Broad changes of shade, as if seen from the air
        float shade = 0.78 + 0.9 * clamp(broad + broad2, 0.0, 0.6);
        land *= shade; rock *= shade;
        float detail = dot(soil, vec3(0.4)) - dot(land, vec3(0.3));
        roadPart = smoothstep(0.3, 0.62, mask.r + clamp(detail, -0.12, 0.12) * 1.4);
        float bare = smoothstep(0.52, 0.8, broad2 * 1.7 + broad * 0.9 + 0.1) * ${look.patches.toFixed(2)} + smoothstep(0.02, 0.3, mask.r) * 0.5;
        rockPart = (1.0 - smoothstep(0.6, 0.78, vUp.y + clamp(dot(rock, vec3(0.33)) - 0.2, -0.12, 0.12))) * (1.0 - roadPart);
        rutDepth = mask.g * roadPart;
        float edge = (texture2D(landMap, g * 0.12).g + texture2D(roadMap, g.yx * 0.31).g - broad * 2.0) * 1.6;
        wetness = smoothstep(0.38, 0.62, mask.b + edge * step(0.04, mask.b)) * roadPart * ${look.wet.toFixed(2)};
        soil *= 1.0 - rutDepth * 0.5;
        diffuseColor.rgb = mix(mix(land, soil, clamp(bare, 0.0, 1.0) * (1.0 - roadPart)), rock, rockPart);
        diffuseColor.rgb = mix(diffuseColor.rgb, soil, roadPart);
        diffuseColor.rgb = mix(diffuseColor.rgb, soil * vec3(0.28, 0.25, 0.22), wetness * 0.85);
        // River banks and bed
        float damp = 1.0 - smoothstep(0.1, 0.9, vAbove);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${world.def.sea ? 'land * vec3(0.66, 0.6, 0.52)' : 'soil * 0.55'}, damp * 0.8);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(mix(0.96, 0.62, damp) - rutDepth * 0.3 * ${look.wet.toFixed(2)}, 0.06, wetness);`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = mix(0.12, 1.0, max(wetness, damp * 0.6));')
      .replace('#include <normal_fragment_maps>', `
        vec2 e = vec2(0.3 / ${WORLD_SIZE.toFixed(1)}, 0.0), uvm = g / ${WORLD_SIZE.toFixed(1)} + 0.5;
        // Tyre ruts look sunken: tilt the lighting where the rut map changes.
        vec2 tilt = vec2(texture2D(roadMask, uvm + e.xy).g - texture2D(roadMask, uvm - e.xy).g, texture2D(roadMask, uvm + e.yx).g - texture2D(roadMask, uvm - e.yx).g) * 0.75;
        #ifdef DETAIL
          vec2 nl = texture2D(landNormal, landUv).xy * 2.0 - 1.0, ns = texture2D(roadNormal, roadUv).xy * 2.0 - 1.0, nr = texture2D(rockNormal, rockUv).xy * 2.0 - 1.0;
          tilt += mix(nl, ns, max(roadPart, clamp(bare, 0.0, 1.0))) * (1.0 - rockPart) * 0.9;
          vec3 along = normalize(cross(vec3(0.0, 1.0, 0.001), vUp)), uphill = cross(vUp, along);
          normal = normalize(normal + (viewMatrix * vec4(along * nr.x + uphill * nr.y, 0.0)).xyz * rockPart * 1.1);
        #endif
        normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz * (1.0 - wetness));
        // Puddles are level with the horizon.
        normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, wetness));`);
  };

  // Split into tiles so that parts outside the view are skipped.
  const attribute = new THREE.BufferAttribute(position, 3), river = new THREE.BufferAttribute(above, 1);
  const whole = new THREE.BufferGeometry().setAttribute('position', attribute);
  whole.setIndex(new THREE.BufferAttribute(cellIndices(0, CELLS, 0, CELLS), 1));
  whole.computeVertexNormals();
  const group = new THREE.Group();
  const tiles = 5, step = CELLS / tiles;
  for (let tx = 0; tx < tiles; tx++) {
    for (let tz = 0; tz < tiles; tz++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', attribute);
      geometry.setAttribute('normal', whole.attributes.normal);
      geometry.setAttribute('above', river);
      geometry.setIndex(new THREE.BufferAttribute(cellIndices(tx * step, (tx + 1) * step, tz * step, (tz + 1) * step), 1));
      const box = new THREE.Box3(), v = new THREE.Vector3();
      for (let ix = tx * step; ix <= (tx + 1) * step; ix++) {
        for (let iz = tz * step; iz <= (tz + 1) * step; iz++) box.expandByPoint(v.fromArray(position, (ix * row + iz) * 3));
      }
      geometry.boundingBox = box;
      geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

function cellIndices(x0: number, x1: number, z0: number, z1: number) {
  const row = CELLS + 1, out = new Uint32Array((x1 - x0) * (z1 - z0) * 6);
  let k = 0;
  for (let ix = x0; ix < x1; ix++) {
    for (let iz = z0; iz < z1; iz++) {
      const p00 = ix * row + iz, zp = p00 + 1, xp = p00 + row, both = xp + 1;
      out.set([p00, zp, xp, zp, both, xp], k);
      k += 6;
    }
  }
  return out;
}

/** Mountains, hills or dunes beyond the edge of the map. Scenery only. */
export function createPeaks({ peaks }: Look, rockMap: THREE.Texture, world: World) {
  const { seed, sea } = world.def;
  const around = 340, rings = 40;
  const position: number[] = [], index: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const radius = 258 + (r / rings) ** 1.25 * 680;
    for (let a = 0; a < around; a++) {
      const t = (a / around) * Math.PI * 2 + (r % 2) * (Math.PI / around);
      const x = Math.cos(t) * radius, z = Math.sin(t) * radius;
      const ridge = 1 - Math.abs(fbm(x * 0.0062 + 40 + seed, z * 0.0062, 4)) * 1.75;
      const big = 0.55 + 0.6 * noise2(x * 0.0034 + 7 + seed, z * 0.0034 + 2);
      const h = smoothstep(262, 620, radius) * (55 + Math.max(0, ridge) ** peaks.sharp * 270 * big) * peaks.height;
      // Open water has no mountains.
      const land = sea ? 1 - smoothstep(-70, 0, world.seaAt(x, z)) : 1;
      position.push(x, (h + (sea ? 16 : -6) + fbm(x * 0.03, z * 0.03, 3) * 16) * land - (1 - land) * 14, z);
      if (r < rings) {
        const b = (a + 1) % around, i = r * around, j = i + around;
        if (r % 2) index.push(i + a, i + b, j + b, i + a, j + b, j + a);
        else index.push(i + a, i + b, j + a, i + b, j + b, j + a);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const p = g.attributes.position, nrm = g.attributes.normal, colors = new Float32Array(p.count * 3), c = new THREE.Color();
  const foot = new THREE.Color(peaks.foot), rock = new THREE.Color(peaks.rock), top = new THREE.Color(peaks.top);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), flat = Math.abs(nrm.getY(i)), n = noise2(p.getX(i) * 0.03, p.getZ(i) * 0.03);
    c.copy(foot).lerp(rock, Math.max(smoothstep(50, 105, y + n * 25), 1 - smoothstep(0.55, 0.8, flat)));
    c.lerp(top, smoothstep(peaks.topAt, peaks.topAt + 34, y + n * 24) * smoothstep(0.4, 0.66, flat));
    c.multiplyScalar(1 + n * 0.12).toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockMap = { value: rockMap };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D rockMap; varying vec3 vAt;').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vec2(vAt.x + vAt.z * 0.7, vAt.y * 1.3 + vAt.z * 0.4);
      float grain = texture2D(rockMap, q * 0.021).g * 0.6 + texture2D(rockMap, q * 0.0063).g * 0.6;
      diffuseColor.rgb *= 0.45 + grain * 1.35;`)
      .replace('#include <normal_fragment_maps>', `
      vec3 bump = vec3(texture2D(rockMap, q * 0.021 + vec2(0.004, 0.0)).g, 0.0, texture2D(rockMap, q * 0.021 + vec2(0.0, 0.004)).g) - texture2D(rockMap, q * 0.021).g;
      normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.z, 0.0)).xyz * 1.6);`);
  };
  return new THREE.Mesh(g, material);
}
