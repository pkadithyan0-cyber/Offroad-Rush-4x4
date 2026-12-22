'use client';
// The garage: a mountain clearing with the chosen vehicle in the middle. Drag to walk around it.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { loadModel, loadTexture, model } from '@/game/assets';
import { createVehicleModel, loadVehicle, type VehicleModel } from '@/game/models';
import { Crowd, wind, type Placed } from '@/game/plants';
import { isMobile } from '@/game/quality';
import { rideHeight } from '@/game/vehicle';
import { createRandom } from '@/shared/noise';
import type { Shape } from '@/shared/shapes';
import { VEHICLES, vehicleDef, type Loadout } from '@/shared/vehicles';

const SUN = new THREE.Vector3(0.66, 0.62, 0.62).normalize();
/** Direction of the mountains, seen from the middle. */
const VIEW = 3.95;
const PLANTS = ['pine', 'fir', 'fern', 'bush', 'slab', 'stone', 'log', 'tyre', 'stump'];

/** Places the camera never goes, so tall things may stand there. */
function forest(phone: boolean) {
  const random = createRandom(12), of = new Map<string, Placed[]>();
  const add = (key: string, r: number, a: number, size: number, y = 0) => {
    if (!of.has(key)) of.set(key, []);
    of.get(key)!.push({ x: Math.sin(a) * r, y, z: Math.cos(a) * r, yaw: random() * 6.283, size, tint: new THREE.Color().setScalar(0.8 + random() * 0.4) });
  };
  for (let i = 0; i < (phone ? 40 : 76); i++) {
    const a = random() * 6.283, r = 17 + random() ** 0.8 * 26;
    if (Math.abs(Math.atan2(Math.sin(a - VIEW), Math.cos(a - VIEW))) < 0.62) continue; // a view of the mountains
    add(random() < 0.55 ? 'pine a' : random() < 0.5 ? 'fir a' : 'fir b', r, a, 0.85 + random() * 0.65);
  }
  for (let i = 0; i < 46; i++) add(random() < 0.6 ? 'fern a' : random() < 0.5 ? 'fern b' : 'bush a', 11.5 + random() * 12, random() * 6.283, 0.7 + random() * 0.6);
  for (let i = 0; i < 16; i++) add(random() < 0.5 ? 'slab a' : 'stone a', 11 + random() * 12, random() * 6.283, 0.4 + random() ** 2 * 1.5, -0.12);
  add('stump a', 10.4, 2.9, 1);
  return of;
}

function Scene({ onReady }: { onReady(): void }) {
  const { gl, scene } = useThree(), crowds = useRef<Crowd[]>([]);
  const done = useRef(onReady);
  done.current = onReady;
  useEffect(() => {
    let cancelled = false;
    const own: THREE.Object3D[] = [], phone = isMobile();
    void (async () => {
      const [sky, soil, relief] = await Promise.all([
        loadTexture(`sky/alps${phone ? '-low' : ''}.webp`, { mipmaps: false }), loadTexture('ground/forest_ground_04.webp'), loadTexture('ground/forest_ground_04-n.webp', { color: false }),
        ...PLANTS.map((p) => loadModel(`nature/${p}`)),
      ] as [Promise<THREE.Texture>, Promise<THREE.Texture>, Promise<THREE.Texture>]);
      if (cancelled) return;
      const picture = sky.clone();
      picture.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(gl);
      scene.environment = pmrem.fromEquirectangular(picture).texture;
      scene.environmentIntensity = 1.75;
      pmrem.dispose();

      // A real mountain field, with its grass laid flat under the vehicle.
      const world = new GroundedSkybox(sky, 9, 130, phone ? 48 : 96);
      world.position.y = 9 - 0.04;
      (world.material as THREE.MeshBasicMaterial).toneMapped = false;
      (world.material as THREE.MeshBasicMaterial).depthWrite = false;
      world.renderOrder = -1;
      world.rotation.y = 1.5;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(11, 72).rotateX(-Math.PI / 2), gravel(soil, relief));
      pad.receiveShadow = true;
      const shade = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2).translate(0, 0.005, 0), new THREE.ShadowMaterial({ opacity: 0.42 }));
      shade.receiveShadow = true;
      own.push(world, shade, pad);

      for (const [key, items] of forest(phone)) {
        const [name, node] = key.split(' '), tree = ['pine', 'fir'].includes(name);
        const crowd = new Crowd(name, node, items, { near: 200, shadow: true, sway: tree ? 0.01 : name === 'fern' || name === 'bush' ? 0.02 : 0 });
        crowds.current.push(crowd);
        own.push(crowd.group);
      }
      const prop = (name: string, x: number, y: number, z: number, scale: [number, number, number], turn: [number, number, number]) => {
        const holder = new THREE.Group(), o = model(`nature/${name}`).getObjectByName('a')!.clone();
        o.traverse((m) => { m.castShadow = m.receiveShadow = true; });
        holder.add(o);
        holder.position.set(x, y, z);
        holder.scale.set(...scale);
        holder.rotation.set(...turn);
        own.push(holder);
      };
      prop('log', -7.6, 0, -6.2, [1.7, 2.6, 2.6], [0, 0.5, 0]);
      prop('tyre', 6.6, 0, -8.2, [0.46, 0.46, 0.46], [-0.2, 0.7, 0]);
      prop('tyre', 7.6, 0.13, -7.4, [0.46, 0.46, 0.46], [-Math.PI / 2, 0, 0.4]);
      for (const o of own) scene.add(o);
      done.current();
    })();
    return () => {
      cancelled = true;
      for (const o of own) {
        o.removeFromParent();
        o.traverse((m) => { if (m instanceof THREE.InstancedMesh) m.dispose(); });
      }
      crowds.current = [];
      scene.environment?.dispose();
      scene.environment = null;
    };
  }, [gl, scene]);
  useFrame(({ camera, clock }) => {
    wind.value = clock.elapsedTime;
    for (const c of crowds.current) c.update(camera.position);
  });
  return null;
}
/** Gravel that fades into the grass around it. */
function gravel(map: THREE.Texture, normalMap: THREE.Texture) {
  const [m, n] = [map.clone(), normalMap.clone()];
  for (const t of [m, n]) t.repeat.setScalar(4.5);
  const material = new THREE.MeshStandardMaterial({ map: m, normalMap: n, roughness: 0.95, transparent: true, color: '#d8d0c2' });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPad;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPad = position.xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPad;').replace('#include <alphatest_fragment>', `
      float rim = length(vPad) + sin(atan(vPad.y, vPad.x) * 7.0) * 0.35 + dot(diffuseColor.rgb, vec3(4.0));
      diffuseColor.a *= 1.0 - smoothstep(5.4, 8.6, rim);`);
  };
  return material;
}

let blob: THREE.Texture | null = null;
/** Soft dark spots where the tyres meet the ground, and under the body. */
function contact(shape: Shape) {
  if (!blob) {
    const c = document.createElement('canvas'), x = (c.width = c.height = 128, c.getContext('2d')!), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,.95)');
    g.addColorStop(0.45, 'rgba(0,0,0,.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    blob = new THREE.CanvasTexture(c);
  }
  const group = new THREE.Group(), material = new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.85 });
  group.position.y = 0.012 - rideHeight(shape);
  const add = (x: number, z: number, w: number, d: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material); m.position.set(x, 0, z); group.add(m); };
  for (const s of [-1, 1]) { add(s * shape.front, shape.wheelbase / 2, 0.62, shape.radius * 1.9); add(s * shape.rear, -shape.wheelbase / 2, 0.62, shape.radius * 1.9); }
  add(0, 0, (shape.front + 0.5) * 2.3, (shape.wheelbase + 1.4) * 1.15);
  return group;
}

/** Shows the chosen vehicle. The old one drives off while the new one rolls in. */
function Vehicle({ loadout, onLoading }: { loadout: Loadout; onLoading(busy: boolean): void }) {
  const holder = useRef<THREE.Group>(null), shown = useRef<{ id: string; model: VehicleModel; at: number; gone: boolean; side: number; tall: number }[]>([]);
  const report = useRef(onLoading), idle = useRef(0);
  report.current = onLoading;
  useEffect(() => {
    let cancelled = false;
    report.current(true);
    loadVehicle(loadout.vehicle).then(() => {
      if (cancelled) return;
      report.current(false);
      const made = createVehicleModel(loadout), before = shown.current.find((s) => !s.gone), same = before?.id === loadout.vehicle;
      const order = (id: string) => VEHICLES.findIndex((v) => v.id === id), side = before && order(before.id) > order(loadout.vehicle) ? -1 : 1;
      for (const s of shown.current) {
        if (s.gone) continue;
        if (same) { s.model.group.removeFromParent(); s.model.dispose(); } else { s.gone = true; s.side = -side; }
      }
      if (same) shown.current = shown.current.filter((s) => s !== before);
      shown.current.push({ id: loadout.vehicle, model: made, at: same ? before!.at : before ? 1 : 0, gone: false, side, tall: rideHeight(vehicleDef(loadout.vehicle).shape) });
      made.group.add(contact(vehicleDef(loadout.vehicle).shape));
      holder.current!.add(made.group);
    }).catch(() => { if (!cancelled) report.current(false); });
    return () => { cancelled = true; };
  }, [loadout]);
  useEffect(() => () => { for (const s of shown.current) { s.model.group.removeFromParent(); s.model.dispose(); } shown.current = []; }, []);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    idle.current += dt;
    for (const s of [...shown.current]) {
      const before = s.at;
      s.at = s.gone ? s.at + dt * (0.5 + s.at * 3.4) : THREE.MathUtils.damp(s.at, 0, 4.2, dt);
      const x = s.side * s.at * 13, moved = (s.at - before) * 13;
      s.model.group.position.set(0, s.tall + Math.sin(idle.current * 34) * 0.0009, x);
      s.model.group.scale.setScalar(1);
      for (const w of s.model.wheels) w.spinner.rotation.x += (moved * s.side) / vehicleDef(s.id as Loadout['vehicle']).shape.radius;
      // He tries the steering now and then.
      const steer = Math.max(0, Math.sin(idle.current * 0.5) - 0.55) * Math.sin(idle.current * 1.1) * 0.55;
      s.model.wheels.forEach((w, i) => { if (i < 2) w.holder.rotation.y = steer; });
      s.model.animate(steer, 0, 0, dt);
      if (s.gone && s.at > 1.25) { s.model.group.removeFromParent(); s.model.dispose(); shown.current.splice(shown.current.indexOf(s), 1); }
    }
  });
  return <group ref={holder} />;
}

/** Slow walk around the vehicle. Dragging turns it, the wheel or a pinch moves closer. */
function Walk({ length, aside }: { length: number; aside: boolean }) {
  const canvas = useThree((s) => s.gl.domElement), turn = useRef({ angle: 0.5, speed: 0.07, height: 0.1, zoom: 1, size: length, x: 0 });
  useEffect(() => {
    const t = turn.current, stop = new AbortController(), { signal } = stop, fingers = new Map<number, [number, number]>();
    let spread = 0;
    canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); spread = 0; canvas.setPointerCapture(e.pointerId); }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      const from = fingers.get(e.pointerId);
      if (!from) return;
      const dx = e.clientX - from[0], dy = e.clientY - from[1];
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size > 1) {
        const [a, b] = [...fingers.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (spread) t.zoom = THREE.MathUtils.clamp(t.zoom * (spread / now), 0.62, 1.3);
        spread = now;
        return;
      }
      t.angle -= dx * 0.0075;
      t.speed = -dx * 0.3;
      t.height = THREE.MathUtils.clamp(t.height + dy * 0.003, 0.05, 0.62);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, (e) => { fingers.delete(e.pointerId); }, { signal });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); t.zoom = THREE.MathUtils.clamp(t.zoom * (1 + e.deltaY * 0.0008), 0.62, 1.3); }, { signal, passive: false });
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.07;
    (t as typeof t & { rest: number }).rest = still;
    canvas.dataset.ready = 'true';
    Object.assign(t, { held: () => fingers.size > 0 });
    return () => stop.abort();
  }, [canvas]);
  useFrame(({ camera, size, clock }, dt) => {
    const t = turn.current as typeof turn.current & { rest: number; held(): boolean }, cam = camera as THREE.PerspectiveCamera;
    // It swings gently to and fro in front of the mountains.
    const drift = (t.rest ?? 0) * Math.cos(clock.elapsedTime * 0.16);
    if (!t.held?.()) { t.speed += (drift - t.speed) * Math.min(1, dt * 2.2); t.angle += t.speed * dt; }
    t.size = THREE.MathUtils.damp(t.size, length, 3, dt);
    const aspect = size.width / size.height, tall = aspect < 1;
    const distance = (4.6 + t.size * 0.82) * t.zoom * (aspect < 1.5 && !tall ? 1.12 : 1);
    cam.fov = tall ? 62 : 34;
    t.x = THREE.MathUtils.damp(t.x, tall ? 0 : aside ? (size.width < 1300 ? 0.13 : 0.03) : -0.055, 6, dt);
    cam.position.set(Math.sin(t.angle) * Math.cos(t.height) * distance, 0.62 + Math.sin(t.height) * distance, Math.cos(t.angle) * Math.cos(t.height) * distance);
    // The vehicle stands a little right of the figures on wide screens, and above the buttons.
    cam.lookAt(0, 1, 0);
    cam.setViewOffset(size.width, size.height, size.width * t.x, size.height * (tall ? -0.03 : 0.015), size.width, size.height);
  });
  return null;
}

export default function Garage3D({ loadout, aside, onLoading }: { loadout: Loadout; /** Leaves room for the panel on the right. */ aside: boolean; onLoading(busy: boolean): void }) {
  const [scene, setScene] = useState(false), [busy, setBusy] = useState(true), [phone] = useState(isMobile);
  useEffect(() => { onLoading(busy || !scene); }, [busy, scene, onLoading]);
  // Fetch the other vehicles quietly, so that browsing them is instant.
  useEffect(() => {
    if (!scene || phone) return;
    let stop = false;
    void (async () => { for (const v of VEHICLES) { if (stop) return; await loadVehicle(v.id).catch(() => {}); } })();
    return () => { stop = true; };
  }, [scene, phone]);
  const { min, max } = vehicleDef(loadout.vehicle).shape;
  return (
    <Canvas shadows="percentage" dpr={[1, phone ? 1.5 : 2]} camera={{ fov: 34, near: 0.1, far: 600 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08, powerPreference: 'high-performance' }}>
      <color attach="background" args={['#6d7f8c']} />
      <Scene onReady={() => setScene(true)} />
      <directionalLight position={SUN.clone().multiplyScalar(40).toArray()} intensity={3.4} color="#ffe9c9" castShadow shadow-mapSize={phone ? [1024, 1024] : [2048, 2048]} shadow-camera-left={-15} shadow-camera-right={15} shadow-camera-top={15} shadow-camera-bottom={-15} shadow-camera-far={90} shadow-bias={-0.0004} shadow-normalBias={0.015} />
      <Vehicle loadout={loadout} onLoading={setBusy} />
      <Walk length={max[2] - min[2]} aside={aside} />
    </Canvas>
  );
}
