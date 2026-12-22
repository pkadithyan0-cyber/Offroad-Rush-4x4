// Everything you see except the jeep: sky, light, ground, mountains, trees, rocks, grass.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom, fbm, noise2, smoothstep, lerp } from './noise.js';
import { WORLD_SIZE, CELLS, CELL, ground } from './world.js';
import { scatterGrass } from './scatter.js';
import { grassTexture, mudTexture, rockTexture, roadMaskTexture } from './textures.js';

const SUN = new THREE.Vector3(-0.55, 0.52, 0.5).normalize();
const HAZE = new THREE.Color('#c3d0d6');

export function createScenery(scene, renderer, layout, quality) {
  scene.fog = new THREE.Fog(HAZE, 90, 1050);
  const sky = createSky();
  scene.add(sky);

  // Bake the sky once into soft reflections for the paint, glass and wet mud.
  const skyScene = new THREE.Scene();
  skyScene.add(sky.clone());
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(skyScene, 0, 1, 2000).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight('#cfe2f2', '#5a5236', 0.9));
  const sun = new THREE.DirectionalLight('#ffe3b8', 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality.shadowMap);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 260 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);

  scene.add(createTerrain(quality), createMountains());
  const { trees, rocks } = layout;
  addInstances(scene, pineGeometry(), trees.filter((t) => t.pine), treeStyle, { shadow: true });
  addInstances(scene, leafyGeometry(), trees.filter((t) => !t.pine), treeStyle, { shadow: true });
  addInstances(scene, rockGeometry(), rocks, rockStyle, { shadow: true, flat: true });
  const grassChunks = addInstances(scene, grassGeometry(), scatterGrass(quality.grass), grassStyle, { cells: 14, double: true });

  const snapped = new THREE.Vector3();
  return {
    /** Keep the sky, shadows and nearby grass centred on the player. */
    update(focus, camera) {
      sky.position.copy(camera.position);
      // Move the shadow area in steps so that shadow edges do not shimmer.
      snapped.copy(focus).divideScalar(4).round().multiplyScalar(4);
      sun.target.position.copy(snapped);
      sun.position.copy(snapped).addScaledVector(SUN, 130);
      for (const chunk of grassChunks) {
        const s = chunk.boundingSphere;
        chunk.visible = s.center.distanceTo(camera.position) - s.radius < quality.grassDistance;
      }
    },
  };
}

// ---------- Sky ----------
function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: SUN }, haze: { value: HAZE } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 sun, haze;
      varying vec3 vDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.07 + 3.1; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec3 color = mix(haze, vec3(0.10, 0.27, 0.56), 1.0 - exp(-up * 3.6));
        float s = max(dot(d, sun), 0.0);
        color += vec3(1.0, 0.72, 0.4) * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.35);
        color += vec3(1.0, 0.9, 0.7) * smoothstep(0.9993, 0.9997, s) * 6.0;
        vec2 p = d.xz / (up + 0.16) * 1.15;
        float c = fbm(p + 4.0);
        float cover = smoothstep(0.50, 0.74, c) * smoothstep(0.02, 0.2, d.y);
        float lit = clamp((c - fbm(p + sun.xz * 0.16 + 4.0)) * 3.0 + 0.72, 0.0, 1.0);
        color = mix(color, mix(vec3(0.52, 0.58, 0.67), vec3(1.0, 0.96, 0.9), lit), cover * 0.88);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1; // after solid objects, so hidden sky pixels cost nothing
  return sky;
}

// ---------- Ground ----------
function createTerrain(quality) {
  const row = CELLS + 1;
  const position = new Float32Array(row * row * 3);
  for (let ix = 0; ix < row; ix++) {
    for (let iz = 0; iz < row; iz++) {
      const i = ix * row + iz;
      position.set([ix * CELL - WORLD_SIZE / 2, ground.heights[i], iz * CELL - WORLD_SIZE / 2], i * 3);
    }
  }
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      grassMap: { value: grassTexture() },
      mudMap: { value: mudTexture() },
      rockMap: { value: rockTexture() },
      roadMask: { value: roadMaskTexture(quality.roadMask) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround; varying float vFlat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position; vFlat = normal.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D grassMap, mudMap, rockMap, roadMask;
        varying vec3 vGround; varying float vFlat;
        float wetness = 0.0; float rutDepth = 0.0;`)
      .replace('#include <map_fragment>', `
        vec2 g = vGround.xz;
        vec3 mask = texture2D(roadMask, g / ${WORLD_SIZE.toFixed(1)} + 0.5).rgb;
        // Each surface mixes a close and a far scale, which hides the repeating pattern.
        vec3 grass = texture2D(grassMap, g * 0.19).rgb * (0.55 + 2.6 * texture2D(grassMap, g * 0.023).g);
        vec3 mud = texture2D(mudMap, g * 0.23).rgb * (0.5 + 5.0 * texture2D(mudMap, g * 0.031).g);
        vec3 rock = texture2D(rockMap, vec2(g.x + g.y, vGround.y * 1.3) * 0.11).rgb;
        float detail = texture2D(mudMap, g * 0.09).g;
        float road = smoothstep(0.32, 0.6, mask.r + (detail - 0.1) * 1.6);
        float steep = 1.0 - smoothstep(0.66, 0.83, vFlat + (detail - 0.1) * 0.6);
        grass = mix(grass, vec3(0.30, 0.25, 0.10) * (0.5 + grass.g * 3.0), smoothstep(8.0, 34.0, vGround.y) * 0.55);
        rutDepth = mask.g * road;
        wetness = smoothstep(0.35, 0.75, mask.b) * road;
        mud *= 1.0 - rutDepth * 0.55;
        mud = mix(mud, vec3(0.055, 0.04, 0.026), wetness * 0.85);
        vec3 land = mix(grass, mud * 0.9, smoothstep(0.02, 0.3, mask.r) * 0.45);
        diffuseColor.rgb = mix(mix(land, rock, steep), mud, road);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(1.0 - rutDepth * 0.35, 0.09, wetness);`)
      .replace('#include <normal_fragment_maps>', `
        // Tyre ruts look sunken: tilt the lighting where the rut map changes.
        vec2 e = vec2(0.3 / ${WORLD_SIZE.toFixed(1)}, 0.0), uvm = g / ${WORLD_SIZE.toFixed(1)} + 0.5;
        float rx = texture2D(roadMask, uvm + e.xy).g - texture2D(roadMask, uvm - e.xy).g;
        float rz = texture2D(roadMask, uvm + e.yx).g - texture2D(roadMask, uvm - e.yx).g;
        normal = normalize(normal + (viewMatrix * vec4(rx, 0.0, rz, 0.0)).xyz * 0.7 * (1.0 - wetness));
        // Puddles are level with the horizon.
        normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, wetness));`);
  };

  // Split into tiles so that parts outside the view are skipped.
  const attribute = new THREE.BufferAttribute(position, 3);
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

function cellIndices(x0, x1, z0, z1) {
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

// ---------- Distant mountains (scenery only, beyond the map edge) ----------
function createMountains() {
  const around = 220, rings = 22;
  const position = [], index = [];
  for (let r = 0; r <= rings; r++) {
    const radius = 262 + (r / rings) ** 1.25 * 640;
    for (let a = 0; a < around; a++) {
      const t = (a / around) * Math.PI * 2 + (r % 2) * (Math.PI / around);
      const x = Math.cos(t) * radius, z = Math.sin(t) * radius;
      const ridge = 1 - Math.abs(fbm(x * 0.0062 + 40, z * 0.0062, 5)) * 2.1;
      const big = 0.55 + 0.6 * noise2(x * 0.0034 + 7, z * 0.0034 + 2);
      const h = smoothstep(262, 620, radius) * (55 + Math.max(0, ridge) ** 1.7 * 270 * big);
      position.push(x, h - 6 + fbm(x * 0.03, z * 0.03, 3) * 16, z);
      if (r < rings) {
        const b = (a + 1) % around, i = r * around, j = i + around;
        if (r % 2) index.push(i + a, i + b, j + b, i + a, j + b, j + a);
        else index.push(i + a, i + b, j + a, i + b, j + b, j + a);
      }
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g = g.toNonIndexed();
  g.computeVertexNormals();

  // Colour each face: forest low down, bare rock on cliffs, snow on high ledges.
  const p = g.attributes.position, nrm = g.attributes.normal;
  const colors = new Float32Array(p.count * 3), c = new THREE.Color();
  const forest = new THREE.Color('#40522f'), rock = new THREE.Color('#6d675f'), snow = new THREE.Color('#eef2f6');
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const flat = Math.abs(nrm.getY(i)), n = noise2(p.getX(i) * 0.03, p.getZ(i) * 0.03);
    c.copy(forest).lerp(rock, Math.max(smoothstep(50, 105, y + n * 25), 1 - smoothstep(0.55, 0.78, flat)));
    c.lerp(snow, smoothstep(118, 150, y + n * 24) * smoothstep(0.42, 0.66, flat));
    c.multiplyScalar(1 + n * 0.12);
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

// ---------- Plants and rocks ----------
function paint(geometry, fn) {
  const p = geometry.attributes.position, colors = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(c, p.getX(i), p.getY(i), p.getZ(i), i);
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

const trunk = (height, top, bottom) => paint(
  new THREE.CylinderGeometry(top, bottom, height, 6, 1, true).translate(0, height / 2, 0).toNonIndexed(),
  (c, x, y) => c.set('#5a4231').multiplyScalar(0.6 + 0.4 * (y / height)),
);

function pineGeometry() {
  const random = createRandom(9);
  const parts = [trunk(2.6, 0.17, 0.27)];
  const layers = 6;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const radius = lerp(2.05, 0.6, t), height = lerp(2.1, 1.7, t), y = 1.2 + i * 1.08;
    const cone = new THREE.ConeGeometry(radius, height, 9, 1, true).toNonIndexed();
    const p = cone.attributes.position;
    // Droop and stagger the branch tips. Matching corners get matching offsets.
    const wobble = Array.from({ length: 9 }, () => [0.78 + random() * 0.42, random() * 0.45]);
    const turn = random() * 6;
    for (let k = 0; k < p.count; k++) {
      if (p.getY(k) > 0) continue;
      const at = Math.round((Math.atan2(p.getX(k), p.getZ(k)) / 6.28318) * 9 + 9) % 9;
      p.setXYZ(k, p.getX(k) * wobble[at][0], p.getY(k) - wobble[at][1], p.getZ(k) * wobble[at][0]);
    }
    cone.rotateY(turn).translate(0, y + height / 2, 0);
    parts.push(paint(cone, (c, px, py, pz) => {
      const edge = Math.hypot(px, pz) / radius;
      c.set('#2c4a2a').lerp(new THREE.Color('#648044'), edge * 0.55 + t * 0.2);
      if (edge < 0.2) c.multiplyScalar(0.62);
    }));
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

function leafyGeometry() {
  const random = createRandom(21);
  const parts = [trunk(3, 0.16, 0.28)];
  const puffs = [[0, 4.5, 0, 1.75], [1.15, 3.7, 0.3, 1.25], [-0.95, 3.8, 0.75, 1.3], [-0.2, 3.6, -1.15, 1.25], [0.35, 5.6, 0.2, 1.15]];
  for (const [x, y, z, r] of puffs) {
    const ball = mergeVertices(new THREE.IcosahedronGeometry(r, 1).deleteAttribute('uv').deleteAttribute('normal'));
    const p = ball.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const s = 0.84 + random() * 0.32;
      p.setXYZ(k, p.getX(k) * s, p.getY(k) * s * 0.88, p.getZ(k) * s);
    }
    ball.translate(x, y, z);
    const flat = ball.toNonIndexed();
    flat.computeVertexNormals();
    parts.push(paint(flat, (c, px, py) => c.set('#40602a').lerp(new THREE.Color('#91a04a'), smoothstep(2.6, 6.4, py))));
  }
  parts[0].computeVertexNormals();
  return mergeGeometries(parts);
}

function rockGeometry() {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('uv').deleteAttribute('normal'));
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    const s = 0.94 + fbm(x * 1.3 + z * 0.8 + 3, y * 1.4 - z * 0.7, 3) * 0.55;
    p.setXYZ(k, x * s * 1.08, Math.max(y * s * 0.9, -0.55), z * s);
  }
  g.computeVertexNormals();
  return paint(g, (c, x, y) => c.set('#5f5b52').lerp(new THREE.Color('#a19b8c'), smoothstep(-0.5, 0.8, y)));
}

function grassGeometry() {
  const random = createRandom(5);
  const position = [], normal = [], color = [];
  const low = new THREE.Color('#4c6129'), high = new THREE.Color('#a9ac58');
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.283 + random(), out = 0.05 + random() * 0.2;
    const x = Math.cos(a) * out, z = Math.sin(a) * out;
    const wx = Math.cos(a + 1.5) * 0.045, wz = Math.sin(a + 1.5) * 0.045;
    const h = 0.38 + random() * 0.38, lean = 0.12 + random() * 0.24;
    position.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
    for (let k = 0; k < 3; k++) {
      normal.push(0, 1, 0); // lit like the ground below, so tufts blend in
      color.push(...(k < 2 ? low : high).toArray());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return g;
}

const treeStyle = (o, item, color) => {
  o.scale.set(item.scale, item.scale * (0.9 + item.tint * 0.3), item.scale);
  color.setHSL(0.13 + item.tint * 0.1, 0.25, 0.72 + item.tint * 0.2);
};
const rockStyle = (o, item, color) => {
  o.scale.setScalar(item.size);
  color.setScalar(0.75 + item.tint * 0.35);
};
const grassStyle = (o, item, color) => {
  o.scale.setScalar(item.scale);
  color.setHSL(0.13 + item.tint * 0.07, 0.4, 0.62 + item.tint * 0.25);
};

/** Draws many copies in one go, grouped by area so that areas out of view are skipped. */
function addInstances(scene, geometry, items, style, { cells = 6, shadow = false, flat = false, double = false }) {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true, flatShading: flat, side: double ? THREE.DoubleSide : THREE.FrontSide,
  });
  const areas = new Map();
  for (const item of items) {
    const key = [item.x, item.z].map((v) => Math.floor((v / WORLD_SIZE + 0.5) * cells)).join();
    if (!areas.has(key)) areas.set(key, []);
    areas.get(key).push(item);
  }
  const o = new THREE.Object3D(), color = new THREE.Color();
  return [...areas.values()].map((list) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((item, i) => {
      o.position.set(item.x, item.y, item.z);
      o.rotation.set(0, item.yaw, 0);
      style(o, item, color);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  });
}
