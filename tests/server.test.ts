// Starts the real server with an empty database and uses it like browsers do.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io, type Socket } from 'socket.io-client';
import type { ClientEvents, RoomState, ServerEvents, Snapshot } from '../src/shared/protocol';
import { getWorld } from '../src/shared/world';

const PORT = 3217, URL_ = `http://localhost:${PORT}`, PASSWORD = 'test-password-123';
const folder = mkdtempSync(join(tmpdir(), 'offroad-'));
let server: ChildProcess;

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server/index.ts'], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production', DATABASE_FILE: join(folder, 'test.db'), ADMIN_USERNAME: 'boss', ADMIN_PASSWORD: PASSWORD, WEB_ORIGIN: 'https://site.example' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve, reject) => {
    server.stdout!.on('data', (d) => { if (String(d).includes('OFFROAD RUSH')) resolve(); });
    server.once('exit', () => reject(new Error('The server stopped. Run "npm run build" first.')));
  });
}, { timeout: 30_000 });
after(() => { server.kill(); rmSync(folder, { recursive: true, force: true }); });

class Client {
  cookie = '';
  async call(method: string, path: string, data?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(URL_ + path, { method, headers: { 'content-type': 'application/json', cookie: this.cookie, ...headers }, body: data === undefined ? undefined : JSON.stringify(data) });
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(';')[0], name = pair.split('=')[0];
      this.cookie = [...this.cookie.split('; ').filter((x) => x && !x.startsWith(`${name}=`)), pair].join('; ');
      if (pair !== `${name}=`) assert.match(c, /HttpOnly/i); // an empty cookie is a sign-out
    }
    return { status: res.status, data: await res.json() };
  }
  socket!: Socket<ServerEvents, ClientEvents>;
  room: RoomState | null = null;
  connect() {
    this.socket = io(URL_, { extraHeaders: { cookie: this.cookie }, forceNew: true, transports: ['websocket'], reconnection: false });
    this.socket.on('room:state', (r) => { this.room = r; });
    return new Promise<void>((resolve, reject) => { this.socket.once('room:state', () => resolve()); this.socket.once('connect_error', reject); });
  }
  async until(check: (r: RoomState | null) => boolean) {
    for (let i = 0; i < 200; i++) { if (check(this.room)) return; await new Promise((r) => setTimeout(r, 50)); }
    throw new Error(`Timed out. Room: ${JSON.stringify(this.room)}`);
  }
}
const settings = { track: 'pine-ridge' as const, laps: 1, maxPlayers: 4 };

test('accounts, profiles and guests', async () => {
  const a = new Client();
  assert.equal((await a.call('POST', '/api/auth/register', { username: 'x', password: 'long enough' })).status, 400);
  assert.equal((await a.call('POST', '/api/auth/register', { username: 'Asha', password: 'short' })).status, 400);
  const made = await a.call('POST', '/api/auth/register', { username: 'Asha', password: 'long enough' });
  assert.equal(made.data.profile.username, 'Asha');
  assert.equal(JSON.stringify(made.data).includes('password'), false);
  assert.equal((await new Client().call('POST', '/api/auth/register', { username: 'asha', password: 'long enough' })).status, 409);
  assert.equal((await new Client().call('POST', '/api/auth/login', { username: 'Asha', password: 'wrong wrong' })).status, 401);
  const b = new Client();
  assert.equal((await b.call('POST', '/api/auth/login', { username: 'ASHA', password: 'long enough' })).status, 200);
  assert.equal((await b.call('PATCH', '/api/profile', { loadout: { vehicle: 'tank' } })).status, 400);
  const loadout = { vehicle: 'nomad', paint: 'cobalt', rims: 'black', rack: false, lights: true, snorkel: false };
  assert.deepEqual((await b.call('PATCH', '/api/profile', { loadout })).data.profile.loadout, loadout);
  assert.deepEqual((await a.call('GET', '/api/profile')).data.profile.loadout, loadout);

  const g = new Client();
  const id = (await g.call('POST', '/api/auth/guest')).data.profile.id;
  const upgraded = (await g.call('POST', '/api/auth/register', { username: 'Was Guest', password: 'long enough' })).data.profile;
  assert.deepEqual([upgraded.id, upgraded.guest], [id, false]);
  await g.call('POST', '/api/auth/logout');
  assert.equal((await g.call('GET', '/api/profile')).data.profile, null);
  assert.equal((await a.call('POST', '/api/auth/logout', undefined, { origin: 'https://evil.example' })).status, 403);
});

test('admin APIs refuse everyone except admins', async () => {
  const player = new Client(), stranger = new Client();
  await player.call('POST', '/api/auth/guest');
  const routes: [string, string][] = [['GET', 'overview'], ['GET', 'players'], ['PATCH', 'players/1'], ['DELETE', 'players/1'], ['GET', 'races'], ['DELETE', 'races/x'], ['DELETE', 'rooms/X'], ['GET', 'settings'], ['PUT', 'settings']];
  for (const [method, path] of routes) {
    for (const c of [player, stranger]) assert.equal((await c.call(method, `/api/admin/${path}`, method === 'GET' ? undefined : {})).status, 401, `${method} ${path}`);
  }
  // A player session is not an admin session, even under the admin cookie's name.
  const forged = new Client();
  forged.cookie = player.cookie.replace('offroad_session', 'offroad_admin');
  assert.equal((await forged.call('GET', '/api/admin/overview')).status, 401);
  assert.equal((await stranger.call('POST', '/api/admin/login', { username: 'boss', password: 'nope' })).status, 401);
  assert.equal((await stranger.call('POST', '/api/admin/login', { username: 'boss', password: PASSWORD })).status, 200);
  assert.equal((await stranger.call('GET', '/api/admin/overview')).status, 200);
});

test('rooms, a synchronized race start, live positions, reconnecting and admin control', async () => {
  const signedOut = new Client();
  await assert.rejects(signedOut.connect(), /signed-out/);

  const [host, guest, admin] = [new Client(), new Client(), new Client()];
  const hostId = (await host.call('POST', '/api/auth/guest')).data.profile.id;
  const guestId = (await guest.call('POST', '/api/auth/guest')).data.profile.id;
  await admin.call('POST', '/api/admin/login', { username: 'boss', password: PASSWORD });
  await host.connect();
  await guest.connect();

  assert.equal((await host.socket.emitWithAck('room:create', { mode: 'multi', settings: { ...settings, maxPlayers: 50 } })).ok, false);
  const made = await host.socket.emitWithAck('room:create', { mode: 'multi', settings });
  assert.ok(made.ok);
  assert.match(made.room.code, /^[A-Z2-9]{5}$/);
  assert.equal((await guest.socket.emitWithAck('room:join', { code: 'ZZZZZ' })).ok, false);
  assert.ok((await guest.socket.emitWithAck('room:join', { code: made.room.code.toLowerCase() })).ok);
  await host.until((r) => r?.players.length === 2);
  assert.equal((await guest.socket.emitWithAck('room:settings', settings)).ok, false);
  assert.equal((await host.socket.emitWithAck('room:start')).ok, false);
  await guest.socket.emitWithAck('room:ready', { ready: true });
  assert.ok((await host.socket.emitWithAck('room:start')).ok);
  await guest.until((r) => r?.phase === 'loading');
  host.socket.emit('race:loaded', { raceId: host.room!.raceId! });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(host.room!.phase, 'loading', 'waits for every player');
  guest.socket.emit('race:loaded', { raceId: guest.room!.raceId! });
  await Promise.all([host, guest].map((c) => c.until((r) => r?.phase === 'racing')));
  assert.equal(host.room!.startAt, guest.room!.startAt);

  // The host drives a few metres, and the guest sees it.
  const world = getWorld('pine-ridge');
  let seen: Snapshot | null = null;
  guest.socket.on('race:snapshot', (s) => { seen = s; });
  const start = world.gridPose(0);
  for (let i = 1; i <= 10; i++) {
    const x = start.x + Math.sin(start.yaw) * i * 0.4, z = start.z + Math.cos(start.yaw) * i * 0.4;
    host.socket.emit('race:move', { epoch: 0, motion: [x, world.heightAt(x, z) + 1, z, 0, Math.sin(start.yaw / 2), 0, Math.cos(start.yaw / 2), 0, 0] });
    await new Promise((r) => setTimeout(r, 50));
  }
  await new Promise((r) => setTimeout(r, 150));
  const [x, , z] = seen!.players.find((p) => p[0] === hostId)![1];
  assert.ok(Math.abs(Math.hypot(x - start.x, z - start.z) - 4) < 0.1);
  assert.ok((await host.socket.emitWithAck('race:reset')).ok);

  // Losing the connection keeps the place in the race.
  guest.socket.disconnect();
  await host.until((r) => r?.players.some((p) => p.id === guestId && !p.connected) ?? false);
  await guest.connect();
  await host.until((r) => r?.players.every((p) => p.connected) ?? false);
  assert.equal(guest.room?.phase, 'racing');

  const live = (await admin.call('GET', '/api/admin/overview')).data;
  assert.deepEqual([live.totals.online, live.totals.racing, live.rooms[0].frames.length], [2, 1, 2]);

  const ended = new Promise((resolve) => guest.socket.once('session:ended', resolve));
  assert.equal((await admin.call('PATCH', `/api/admin/players/${guestId}`, { banned: true })).status, 200);
  assert.match(String(await ended), /banned/);
  assert.equal((await guest.call('GET', '/api/profile')).data.profile, null);

  const removed = new Promise((resolve) => host.socket.once('room:removed', resolve));
  assert.equal((await admin.call('DELETE', `/api/admin/rooms/${made.room.code}`)).status, 200);
  await removed;
  assert.equal((await admin.call('PUT', '/api/admin/settings', { maxRooms: 0 })).status, 400);
  assert.equal((await admin.call('PUT', '/api/admin/settings', { maintenance: true })).data.settings.maintenance, true);
  assert.equal((await host.socket.emitWithAck('room:create', { mode: 'solo', settings })).ok, false);
  await admin.call('PUT', '/api/admin/settings', { maintenance: false });
  assert.ok((await host.socket.emitWithAck('room:create', { mode: 'solo', settings })).ok);
  host.socket.disconnect();
});

test('players whose page comes from the other site', async () => {
  const c = new Client(), site = { origin: 'https://site.example' };
  assert.equal((await c.call('POST', '/api/auth/guest', undefined, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await c.call('POST', '/api/auth/guest', undefined, site)).status, 200);
  assert.equal((await new Client().call('POST', '/api/ticket', undefined, site)).status, 401);
  const { ticket } = (await c.call('POST', '/api/ticket', undefined, site)).data;
  const join = (auth: object, origin: string) => new Promise<string>((resolve) => {
    const s = io(URL_, { auth, extraHeaders: { origin }, forceNew: true, transports: ['websocket'], reconnection: false });
    s.once('room:state', () => { s.disconnect(); resolve('in'); });
    s.once('connect_error', (e) => { s.disconnect(); resolve(e.message); });
  });
  assert.notEqual(await join({ ticket }, 'https://evil.example'), 'in');
  assert.equal(await join({ ticket }, site.origin), 'in');
  assert.equal(await join({ ticket }, site.origin), 'signed-out', 'a pass works once');
  assert.equal(await join({}, site.origin), 'signed-out');
});
