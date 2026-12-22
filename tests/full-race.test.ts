// Ten players race a whole lap over real connections, each with the real physics.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io, type Socket } from 'socket.io-client';
import type { ClientEvents, RoomState, ServerEvents } from '../src/shared/protocol';
import { scatterScenery } from '../src/shared/scatter';
import { VEHICLES } from '../src/shared/vehicles';
import { getWorld } from '../src/shared/world';
import { createPhysics, STEP } from '../src/game/physics';
import { Vehicle } from '../src/game/vehicle';
import { Autopilot } from '../src/game/autopilot';

const folder = mkdtempSync(join(tmpdir(), 'offroad-race-'));
process.env.DATABASE_FILE = join(folder, 'test.db');
const { COOKIES, createGuest, createSession, playerFromToken, saveLoadout } = await import('../src/server/auth');
const { startRealtime } = await import('../src/server/realtime');
const { leaderboard, profileOf, raceHistory } = await import('../src/server/results');

let server: Server, realtime: ReturnType<typeof startRealtime>, url = '';
before(async () => {
  server = createServer();
  realtime = startRealtime(server);
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as { port: number }).port}`;
});
after(() => { realtime.stop(); rmSync(folder, { recursive: true, force: true }); });

test('ten players race without one false correction, and the third finisher ends it for all', { timeout: 110_000 }, async () => {
  const map = getWorld('pine-ridge'), layout = scatterScenery(map);
  const bots = await Promise.all(Array.from({ length: 10 }, async (_, i) => {
    const id = createGuest(), token = createSession('player', id), def = VEHICLES[i % VEHICLES.length];
    saveLoadout(id, { ...playerFromToken(token)!.loadout, vehicle: def.id });
    const socket: Socket<ServerEvents, ClientEvents> = io(url, { extraHeaders: { cookie: `${COOKIES.player}=${token}` }, forceNew: true, transports: ['websocket'] });
    const physics = await createPhysics(map, layout), vehicle = new Vehicle(physics, map, def);
    const bot = { id, token, socket, physics, vehicle, pilot: new Autopilot(map, vehicle, 0.86 + i * 0.015), room: null as RoomState | null, epoch: 0, corrections: 0, snapshots: 0, done: false };
    socket.on('room:state', (r) => { bot.room = r; });
    socket.on('race:snapshot', (s) => { bot.snapshots++; bot.done = s.players.find((p) => p[0] === id)?.[3] != null; });
    socket.on('race:correct', ({ pose, epoch }) => { bot.corrections++; bot.epoch = epoch; vehicle.place(pose); });
    await new Promise<void>((r) => { socket.once('room:state', () => r()); });
    return bot;
  }));
  const [host, ...others] = bots;
  const made = await host.socket.emitWithAck('room:create', { mode: 'multi', settings: { track: 'pine-ridge', laps: 1, maxPlayers: 10 } });
  assert.ok(made.ok);
  for (const b of others) {
    assert.ok((await b.socket.emitWithAck('room:join', { code: made.room.code })).ok);
    await b.socket.emitWithAck('room:ready', { ready: true });
  }
  assert.ok((await host.socket.emitWithAck('room:start')).ok);
  const until = async (check: () => boolean) => { while (!check()) await new Promise((r) => setTimeout(r, 20)); };
  await until(() => bots.every((b) => b.room?.phase === 'loading'));
  for (const b of bots) {
    b.vehicle.place(map.gridPose(b.room!.players.find((p) => p.id === b.id)!.slot));
    b.socket.emit('race:loaded', { raceId: b.room!.raceId! });
  }
  await until(() => bots.every((b) => b.room?.phase === 'racing'));

  const begin = performance.now();
  let steps = 0;
  while (bots.some((b) => b.room?.phase === 'racing')) {
    for (; steps * STEP * 1000 < performance.now() - begin; steps++) {
      for (const b of bots) {
        if (b.done) continue;
        if (b.pilot.step(STEP)) {
          const reply = await b.socket.emitWithAck('race:reset');
          if (reply.ok) { b.epoch = reply.epoch; b.vehicle.place(reply.pose); }
        }
        b.vehicle.update(b.pilot.input);
        b.physics.step();
        if (steps % 3) continue;
        const p = b.vehicle.body.translation(), q = b.vehicle.body.rotation();
        b.socket.emit('race:move', { epoch: b.epoch, motion: [p.x, p.y, p.z, q.x, q.y, q.z, q.w, b.vehicle.steer, 0] });
      }
    }
    await new Promise((r) => setTimeout(r, 4));
  }
  const results = host.room!.results!;
  for (const r of results) console.log(`  ${r.position}. ${r.vehicle} ${r.time?.toFixed(3)} s, top ${(r.topSpeed * 3.6).toFixed(0)}, average ${(r.averageSpeed * 3.6).toFixed(0)} km/h, resets ${r.resets}`);
  const rate = Math.min(...bots.map((b) => b.snapshots)) / ((performance.now() - begin) / 1000);
  console.log(`  slowest update rate: ${rate.toFixed(1)} per second`);
  assert.deepEqual(bots.map((b) => b.corrections), bots.map(() => 0));
  assert.equal(results.length, 10);
  assert.deepEqual(results.map((r) => r.time !== null), results.map((_, i) => i < 3));
  for (const b of bots) assert.deepEqual(b.room!.results, results, 'everyone gets the same result');
  assert.deepEqual(results.slice(0, 3).sort((a, b) => a.time! - b.time!).map((r) => r.id), results.slice(0, 3).map((r) => r.id));
  assert.ok(rate > 15);
  assert.equal(raceHistory({ limit: 5, offset: 0 }).races[0].results.length, 10);
  assert.equal(leaderboard('lap', 'pine-ridge').length, 3);
  assert.equal(leaderboard('wins', 'pine-ridge')[0].id, results[0].id);
  const winner = bots.find((b) => b.id === results[0].id)!;
  assert.deepEqual(((s) => [s.races, s.wins, s.podiums])(profileOf(playerFromToken(winner.token)!).stats), [1, 1, 1]);
  bots.forEach((b) => b.socket.disconnect());
});
