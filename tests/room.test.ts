// The server decides the race. These tests drive a room with a simulated clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, parseMotion, type RoomHost } from '../src/server/room';
import type { FinishedRace } from '../src/server/results';
import { DEFAULT_LOADOUT } from '../src/shared/vehicles';
import type { Motion } from '../src/shared/protocol';
import { GATES, TRACK_POINTS } from '../src/shared/world';
import { getWorld } from '../src/shared/world';

const world = getWorld('pine-ridge');
const metres = world.length / TRACK_POINTS;

function setup(players: number, laps = 1) {
  const saved: FinishedRace[] = [], sent: [number, string][] = [];
  const host: RoomHost = { send: (id, event, ..._args) => { sent.push([id, event]); }, save: (r) => { saved.push(r); } };
  const room = new Room('TEST2', players === 1 ? 'solo' : 'multi', { track: 'pine-ridge', laps, maxPlayers: 10 }, host);
  for (let id = 1; id <= players; id++) assert.ok(room.join({ id, username: `P${id}`, loadout: DEFAULT_LOADOUT }).ok);
  let now = Date.now();
  const go = () => {
    for (let id = 2; id <= players; id++) room.setReady(id, true);
    assert.deepEqual(room.start(1), { ok: true });
    for (let id = 1; id <= players; id++) room.loaded(id, room.state().raceId);
    room.tick(now);
    now = room.startAt!;
    room.tick(now);
    assert.equal(room.phase, 'racing');
  };
  const corrections = (id: number) => sent.filter(([to, e]) => to === id && e === 'race:correct').length;
  const at = (index: number): Motion => {
    const p = world.trackPose(index);
    return [p.x, p.y + 0.9, p.z, 0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2), 0, 0];
  };
  /** Follows the road at a speed until a distance is covered. */
  const drive = (id: number, from: number, to: number, speed: number) => {
    let d = from;
    while (d < to) {
      now += 50;
      d += speed * 0.05;
      room.move(id, { epoch: room.members.get(id)!.run!.epoch, motion: at(d / metres) }, now);
      room.tick(now);
    }
  };
  return { room, saved, go, drive, corrections, at, clock: () => now, wait: (ms: number) => { now += ms; room.tick(now); } };
}

test('an honest race is timed by the server and saved', () => {
  const s = setup(2);
  s.go();
  s.drive(1, -8, world.length + 5, 20);
  assert.equal(s.corrections(1), 0);
  assert.equal(s.room.phase, 'racing', 'the second player can still finish');
  s.wait(10 * 60_000);
  assert.equal(s.room.phase, 'racing', 'no timer ends the race after the winner');
  s.wait(11 * 60_000);
  assert.equal(s.room.phase, 'results', 'only the 20 minute safety limit does');
  const [first, second] = s.saved[0].results;
  assert.equal(first.id, 1);
  const expected = (world.length + 8) / 20;
  assert.ok(Math.abs(first.time! - expected) < expected * 0.04, `time ${first.time} is close to ${expected}`);
  assert.equal(first.bestLap, first.time);
  assert.ok(Math.abs(first.averageSpeed - 20) < 1.5);
  assert.deepEqual([second.time, second.out], [null, 'time']);
});

const lap = world.length + 5;
test('the race ends for everyone when the third player finishes, not before', () => {
  const s = setup(5);
  s.go();
  s.drive(4, -20, lap - 200, 20); // nearly there, but will not make it
  s.drive(3, -20, lap, 20);
  assert.equal(s.room.phase, 'racing', 'one finisher');
  s.drive(3, lap, lap + 30, 15); // rolling on, and over the line again, changes nothing
  s.drive(3, -8, 10, 15);
  assert.equal(s.room.phase, 'racing', 'the same finisher is not counted twice');
  s.drive(1, -8, lap, 20);
  assert.equal(s.room.phase, 'racing', 'two finishers');
  s.drive(5, -20, lap, 20);
  assert.equal(s.room.phase, 'results', 'three finishers');
  const { results } = s.room.state();
  assert.deepEqual(results!.slice(0, 3).map((r) => [r.position, r.id]), [[1, 3], [2, 1], [3, 5]]);
  assert.ok(results![0].time! < results![1].time! && results![1].time! < results![2].time!);
  assert.deepEqual(results!.slice(3).map((r) => [r.id, r.time, r.out]), [[4, null, 'time'], [2, null, 'time']]);
  // Whoever was still driving cannot finish any more.
  s.drive(4, lap - 200, lap, 20);
  assert.equal(s.room.reset(4, s.clock()).ok, false);
  assert.deepEqual(s.room.state().results, results);
  assert.equal(s.saved.length, 1, 'saved once');
});

test('four players side by side: exactly three qualify', () => {
  const s = setup(4);
  s.go();
  let now = s.clock();
  for (let d = -20; d < lap + 20; d++) {
    now += 50;
    for (const id of [1, 2, 3, 4]) s.room.move(id, { epoch: s.room.members.get(id)!.run!.epoch, motion: s.at((d - id * 0.2) / metres) }, now);
    s.room.tick(now);
  }
  assert.equal(s.room.phase, 'results');
  assert.deepEqual(s.saved[0].results.map((r) => [r.id, r.time !== null]), [[1, true], [2, true], [3, true], [4, false]]);
  assert.equal(s.saved.length, 1);
});

test('a finisher who leaves keeps the place, and with fewer than three drivers the race ends when all are done', () => {
  const s = setup(4);
  s.go();
  s.drive(2, -20, lap, 20);
  s.room.leave(2);
  s.drive(1, -8, lap, 20);
  assert.equal(s.room.phase, 'racing');
  s.drive(3, -20, lap, 20);
  assert.deepEqual(s.saved[0].results.map((r) => [r.position, r.id, r.out]), [[1, 2, null], [2, 1, null], [3, 3, null], [4, 4, 'time']]);

  const two = setup(2);
  two.go();
  two.drive(1, -8, lap, 20);
  assert.equal(two.room.phase, 'racing');
  two.drive(2, -8, lap, 20);
  assert.equal(two.room.phase, 'results');
});

test('teleporting and driving too fast are refused', () => {
  const s = setup(2);
  s.go();
  s.drive(1, -8, 10, 15);
  const passed = s.room.members.get(1)!.run!.tracker.passed;
  s.room.move(1, { epoch: 0, motion: s.at(TRACK_POINTS / 2) }, s.clock() + 50);
  assert.equal(s.corrections(1), 1);
  assert.equal(s.room.members.get(1)!.run!.tracker.passed, passed);
  // Moves sent before the correction arrived are ignored.
  s.room.move(1, { epoch: 0, motion: s.at(12) }, s.clock() + 100);
  assert.equal(s.corrections(1), 1);

  const fast = setup(2);
  fast.go();
  fast.drive(2, -10, 600, 60);
  assert.ok(fast.corrections(2) > 0, 'double speed is refused');
});

test('jumping from checkpoint to checkpoint cannot beat the vehicle\'s top speed', () => {
  const s = setup(2);
  s.go();
  let now = s.clock(), gate = 0;
  const begin = now;
  while (!s.room.members.get(1)!.run!.tracker.finished && now - begin < 200_000) {
    now += 250;
    const run = s.room.members.get(1)!.run!;
    gate = run.tracker.passed;
    s.room.move(1, { epoch: run.epoch, motion: s.at((gate % GATES) * (TRACK_POINTS / GATES) + 2) }, now);
  }
  const seconds = (now - begin) / 1000;
  assert.ok(seconds > world.length * 0.6 / 33, `took ${seconds} s`);
});

test('flying, leaving the map and broken data are refused', () => {
  const s = setup(2);
  s.go();
  const high = s.at(-5);
  high[1] += 60;
  s.room.move(1, { epoch: 0, motion: high }, s.clock() + 500);
  assert.equal(s.corrections(1), 1);
  assert.equal(parseMotion([NaN, 0, 0, 0, 0, 0, 1, 0, 0]), null);
  assert.equal(parseMotion([0, 0, 0, 0, 0, 0, 9, 0, 0]), null);
  assert.equal(parseMotion('x'), null);
  for (const bad of [null, 5, {}, { epoch: 1, motion: {} }]) s.room.move(1, bad, s.clock() + 600);
});

test('driving backwards over the line does not count as a lap', () => {
  const s = setup(1);
  s.go();
  s.drive(1, -8, 6, 10);
  for (let i = 0; i < 5; i++) {
    for (const d of [6, 0, -6, 0, 6]) { s.wait(1000); s.room.move(1, { epoch: 0, motion: s.at(d / metres) }, s.clock()); }
  }
  assert.equal(s.room.members.get(1)!.run!.tracker.passed, 1);
});

test('a reset never moves a player past the next checkpoint', () => {
  const s = setup(2);
  s.go();
  s.drive(1, -8, 60, 20);
  const next = s.room.members.get(1)!.run!.tracker.nextGate;
  const reply = s.room.reset(1, s.clock());
  assert.ok(reply.ok);
  assert.ok((reply.pose.x - next.x) * next.tx + (reply.pose.z - next.z) * next.tz < 0);
  assert.equal(s.room.reset(1, s.clock() + 100).ok, false, 'there is a pause between resets');
});

test('rooms: limits, host rules, leaving and playing again', () => {
  const s = setup(3);
  assert.equal(s.room.start(2).ok, false, 'only the host starts');
  assert.equal(s.room.start(1).ok, false, 'everyone must be ready');
  s.go();
  assert.equal(s.room.join({ id: 9, username: 'Late', loadout: DEFAULT_LOADOUT }).ok, false);
  s.room.leave(1);
  assert.equal(s.room.hostId, 2, 'the next player becomes host');
  s.room.leave(3);
  s.drive(2, -10, world.length + 5, 20);
  assert.equal(s.room.phase, 'results', 'ends as soon as nobody is left driving');
  assert.equal(s.saved[0].results.length, 3);
  assert.equal(s.saved[0].results[0].id, 2);
  assert.ok(s.saved[0].results.slice(1).every((r) => r.out === 'left'));
  assert.ok(s.room.again(2).ok);
  assert.equal(s.room.phase, 'lobby');

  const full = setup(10);
  assert.equal(full.room.join({ id: 11, username: 'P11', loadout: DEFAULT_LOADOUT }).ok, false);
});
