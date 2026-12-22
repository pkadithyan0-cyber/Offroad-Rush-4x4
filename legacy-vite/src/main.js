// Starts the game and runs the main loop.
import * as THREE from 'three';
import { scatterScenery } from './scatter.js';
import { createPhysics, STEP } from './physics.js';
import { Vehicle, WHEELS } from './vehicle.js';
import { createScenery } from './scenery.js';
import { createJeep } from './jeep.js';
import { createControls } from './controls.js';
import { FollowCamera } from './camera.js';
import { heightAt } from './world.js';

const $ = (id) => document.getElementById(id);

const isMobile = matchMedia('(pointer: coarse)').matches;
const QUALITY = isMobile
  ? { pixelRatio: 1.4, shadowMap: 1024, grass: 4500, grassDistance: 60, roadMask: 1024 }
  : { pixelRatio: 2, shadowMap: 2048, grass: 16000, grassDistance: 110, roadMask: 2048 };

async function start() {
  await new Promise((r) => setTimeout(r, 30)); // let the loading screen appear first

  const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const layout = scatterScenery();
  const world = await createPhysics(layout);
  const vehicle = new Vehicle(world);
  const scene = new THREE.Scene();
  const scenery = createScenery(scene, renderer, layout, QUALITY);
  const jeep = createJeep();
  scene.add(jeep.group);
  const follow = new FollowCamera();
  const input = createControls({ onReset: () => vehicle.reset() });

  let pixelRatio = Math.min(devicePixelRatio, QUALITY.pixelRatio);
  const resize = () => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(innerWidth, innerHeight, false);
    follow.camera.aspect = innerWidth / innerHeight;
    follow.camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  // Physics runs at a fixed 60 steps per second. Drawing blends between the last two
  // steps, so movement is smooth on 60, 90, 120 or 144 Hz screens.
  const snapshot = () => ({ position: new THREE.Vector3(), rotation: new THREE.Quaternion(), wheels: WHEELS.map(() => ({ length: 0, spin: 0, steer: 0 })) });
  let before = snapshot(), after = snapshot();
  const capture = (s) => {
    s.position.copy(vehicle.body.translation());
    s.rotation.copy(vehicle.body.rotation());
    vehicle.wheels.forEach((w, i) => Object.assign(s.wheels[i], { length: w.length, spin: w.spin, steer: w.steer }));
  };

  let stuckTime = 0;
  const physicsStep = () => {
    [before, after] = [after, before];
    vehicle.update(input);
    world.step();
    capture(after);
    const p = after.position;
    if (p.y < heightAt(p.x, p.z) - 4) vehicle.reset(); // safety net if it ever gets under the ground
    if (vehicle.teleported) {
      vehicle.teleported = false;
      capture(after);
      capture(before);
      follow.snap(after.position, yawOf(after.rotation));
    }
    stuckTime = vehicle.uprightness() < 0.35 ? stuckTime + STEP : 0;
  };

  const forward = new THREE.Vector3();
  const yawOf = (q) => {
    forward.set(0, 0, 1).applyQuaternion(q);
    return Math.atan2(forward.x, forward.z);
  };

  const draw = (t, dt) => {
    const { lerp } = THREE.MathUtils;
    jeep.group.position.lerpVectors(before.position, after.position, t);
    jeep.group.quaternion.slerpQuaternions(before.rotation, after.rotation, t);
    const heights = jeep.wheels.map(({ holder, spinner }, i) => {
      const a = before.wheels[i], b = after.wheels[i];
      holder.position.y = WHEELS[i].y - lerp(a.length, b.length, t);
      holder.rotation.y = lerp(a.steer, b.steer, t);
      spinner.rotation.x = lerp(a.spin, b.spin, t);
      return holder.position.y;
    });
    jeep.axles.forEach((axle, i) => {
      const left = heights[i * 2], right = heights[i * 2 + 1];
      axle.position.set(0, (left + right) / 2, WHEELS[i * 2].z);
      axle.rotation.z = Math.atan2(left - right, WHEELS[0].x * 2);
    });
    jeep.setBrakeLights(vehicle.braking);
    follow.update(jeep.group.position, yawOf(jeep.group.quaternion), Math.abs(vehicle.speed), dt);
    scenery.update(jeep.group.position, follow.camera);
    renderer.render(scene, follow.camera);

    $('speed-value').textContent = Math.round(Math.abs(vehicle.speed) * 3.6);
    $('flipped').hidden = stuckTime < 1.5;
  };

  // If the device cannot keep up, lower the resolution a little at a time.
  let frames = 0, elapsed = 0;
  const keepSmooth = (dt) => {
    frames++;
    elapsed += dt;
    if (elapsed < 2) return;
    if (frames / elapsed < 48 && pixelRatio > 0.75) {
      pixelRatio = Math.max(0.75, pixelRatio * 0.85);
      resize();
    }
    frames = elapsed = 0;
  };

  physicsStep();
  await renderer.compileAsync(scene, follow.camera);

  let last = performance.now(), pending = 0;
  renderer.setAnimationLoop((now) => {
    const real = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(real, 0.1); // after a pause, carry on from where we were
    pending += dt;
    while (pending >= STEP) {
      physicsStep();
      pending -= STEP;
    }
    draw(pending / STEP, dt);
    if (real < 0.5) keepSmooth(real);
  });
  $('loading').classList.add('done');

  if (import.meta.env.DEV) window.__game = { vehicle, renderer, scene, follow, input };
}

start().catch((error) => {
  console.error(error);
  $('loading-text').textContent = 'The game could not start. Update your browser, and check that hardware acceleration (WebGL) is turned on.';
});
