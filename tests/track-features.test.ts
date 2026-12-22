// Shortcuts, bridges and jumps must work with the real physics and the real checkpoint rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../src/shared/tracks';
import { getWorld, TRACK_POINTS } from '../src/shared/world';
import { scatterScenery } from '../src/shared/scatter';
import { VEHICLES } from '../src/shared/vehicles';
import { createPhysics, STEP } from '../src/game/physics';
import { Vehicle } from '../src/game/vehicle';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
for (const track of TRACKS) {
  test(`${track.name}: shortcuts, bridges and jumps`, async () => {
    const map = getWorld(track.id), layout = scatterScenery(map);
    assert.ok(map.bridges.length >= 1 && map.jumps.length >= 1 && map.shortcuts.length >= 1);

    // Bridges stand clear of the water, and everything that asks for the height gets the deck.
    for (const b of map.bridges) for (let i = b.from; i <= b.to; i++) {
      const p = map.trackPose(i);
      assert.ok(Math.abs(p.y - map.points[(i + TRACK_POINTS) % TRACK_POINTS].y) < 0.3, `deck height at ${i}`);
      assert.equal(map.waterLevelAt(p.x, p.z), null);
      assert.ok(p.y - map.groundAt(p.x, p.z) > -0.1);
    }
    // No checkpoint lies between the two ends of a shortcut.
    for (const c of map.shortcuts) assert.ok(c.to > c.from && !map.gates.some((g) => g.index >= c.from && g.index <= c.to), 'no gate is skipped');

    for (const def of [VEHICLES[0], ...VEHICLES.filter((v) => ['desert-buggy', 'mountain-king', 'iron-explorer'].includes(v.id))]) {
      const world = await createPhysics(map, layout), vehicle = new Vehicle(world, map, def);
      const input = { forward: false, reverse: false, left: false, right: false, brake: false, drift: false } as unknown as Parameters<Vehicle['update']>[0];
      const steerTo = (x: number, z: number, limit: number) => {
        const p = vehicle.body.translation(), q = vehicle.body.rotation(), yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
        const want = wrap(Math.atan2(x - p.x, z - p.z) - yaw) * 1.1;
        input.left = want > vehicle.steer + 0.015; input.right = want < vehicle.steer - 0.015;
        input.forward = vehicle.speed < limit; input.brake = vehicle.speed > limit + 3;
        vehicle.update(input); world.step();
      };
      for (const c of map.shortcuts) {
        vehicle.place(map.trackPose(c.from - 14));
        let time = 0, at = 0;
        // Through once it is back on the road at the far end
        const through = () => { const p = vehicle.body.translation(); return at > 45 && map.roadDistanceAt(p.x, p.z) < 5; };
        while (!through() && time < 30) {
          const p = vehicle.body.translation();
          while (at < c.points.length - 1 && Math.hypot(c.points[at].x - p.x, c.points[at].z - p.z) < 7) at++;
          steerTo(c.points[at].x, c.points[at].z, 13);
          time += STEP;
        }
        assert.ok(through(), `${def.name} gets through the shortcut at ${c.from} (stopped at ${at} of 60)`);
        assert.ok(vehicle.uprightness() > 0.5);
        console.log(`  ${track.name} ${def.name}: shortcut ${c.from}-${c.to} in ${time.toFixed(1)} s`);
      }
      for (const j of map.jumps) {
        vehicle.place(map.trackPose(j.index - 26));
        let air = 0, time = 0;
        while (time < 8) {
          const p = vehicle.body.translation(), t = map.trackPose(map.nearestIndex(p.x, p.z) + 6);
          steerTo(t.x, t.z, 30);
          if (!vehicle.grounded) air += STEP;
          time += STEP;
        }
        assert.ok(air > 0.2, `${def.name} takes off at ${j.index}`);
        assert.ok(vehicle.uprightness() > 0.5, 'and lands on its wheels');
        console.log(`  ${track.name} ${def.name}: ${air.toFixed(1)} s in the air`);
      }
      world.free();
    }
  });
}
