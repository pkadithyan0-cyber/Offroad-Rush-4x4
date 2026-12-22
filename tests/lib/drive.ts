// The autopilot must be able to finish a lap of every track, with the real physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { trackDef, type TrackId } from '../../src/shared/tracks';
import { getWorld, GATES } from '../../src/shared/world';
import { scatterScenery } from '../../src/shared/scatter';
import { VEHICLES } from '../../src/shared/vehicles';
import { RaceTracker, formatTime } from '../../src/shared/race';
import { createPhysics, STEP } from '../../src/game/physics';
import { Vehicle } from '../../src/game/vehicle';
import { Autopilot } from '../../src/game/autopilot';

export function driveTrack(id: TrackId) {
  const track = trackDef(id);
  test(`${track.name}: every vehicle can finish a lap`, async () => {
    const map = getWorld(track.id);
    if (track.river) assert.ok(map.fords.length >= 1, 'has a river crossing');
    assert.ok(map.obstacles.length >= 8, 'has obstacles');
    const layout = scatterScenery(map);
    for (const def of VEHICLES) {
      const world = await createPhysics(map, layout);
      const vehicle = new Vehicle(world, map, def);
      vehicle.place(map.gridPose(0));
      const pilot = new Autopilot(map, vehicle);
      const race = new RaceTracker(map, 1);
      let time = 0, resets = 0, top = 0, last = vehicle.body.translation();
      const surfaces = new Set<string>(), stuck: string[] = [];
      while (!race.finished && time < 240) {
        if (pilot.step(STEP)) {
          resets++;
          stuck.push(`${vehicle.surface}@${map.nearestIndex(last.x, last.z)}`);
          vehicle.place(map.resetPose(race.resetIndex(last.x, last.z)));
          last = vehicle.body.translation();
        }
        vehicle.update(pilot.input);
        world.step();
        const p = vehicle.body.translation();
        race.move(last.x, last.z, p.x, p.z, time, time + STEP);
        last = p;
        time += STEP;
        surfaces.add(vehicle.surface);
        top = Math.max(top, vehicle.speed);
      }
      console.log(`  ${track.name} (${Math.round(map.length)} m) ${def.name}: ${formatTime(race.finishTime)}, top ${(top * 3.6).toFixed(0)} km/h, resets ${resets} ${stuck.join(' ')}, ${[...surfaces].join('/')}`);
      assert.ok(race.finished, `${def.name} finished`);
      assert.equal(race.passed, GATES + 1);
      assert.ok(resets <= 2, 'the track can be driven without getting stuck');
      assert.ok(!track.river || surfaces.has('water'));
      assert.ok(!track.bogs.length || surfaces.has('bog'));
      assert.ok(surfaces.has(track.ground.road));
      world.free();
    }
  });
}
