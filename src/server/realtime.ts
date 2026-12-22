// Socket.IO: connects signed-in players to their rooms.
import { randomInt } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { MAX_LAPS, MIN_PLAYERS, type ClientEvents, type Reply, type RoomSettings, type ServerEvents } from '@/shared/protocol';
import { isTrackId } from '@/shared/tracks';
import { parseLoadout } from '@/shared/vehicles';
import { COOKIES, playerFromToken, saveLoadout, touch, type Player } from './auth';
import { setHub } from './hub';
import { saveRace } from './results';
import { Room, type RoomHost } from './room';
import { getSettings } from './settings';
import { redeemTicket, trustedOrigin, webOrigins } from './tickets';

type GameSocket = Socket<ClientEvents, ServerEvents, object, { playerId: number; token: string }>;
const fail = (error: string): Reply<never> => ({ ok: false, error });
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // nothing that looks alike

export function readCookie(header: string | undefined, name: string) {
  return header?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
}

export function startRealtime(server: HttpServer) {
  const rooms = new Map<string, Room>();
  const sockets = new Map<number, GameSocket>();
  const roomOf = (id: number) => { for (const r of rooms.values()) if (r.members.has(id)) return r; };

  const io = new Server<ClientEvents, ServerEvents, object, { playerId: number; token: string }>(server, {
    maxHttpBufferSize: 10_000,
    destroyUpgrade: false, // Next.js uses WebSockets too, while developing
    pingInterval: 10_000, pingTimeout: 10_000,
    allowRequest: (req, done) => {
      const { origin, host } = req.headers;
      done(null, !origin || trustedOrigin(origin, host));
    },
    cors: webOrigins().length ? { origin: webOrigins() } : undefined,
  });

  const host: RoomHost = {
    send: (id, event, ...args) => { sockets.get(id)?.emit(event, ...args); },
    save: (race) => {
      try { saveRace(race); } catch (error) { console.error('Could not save a race result', error); }
    },
  };

  const newCode = () => {
    let code: string;
    do code = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
    return code;
  };
  const leaveRoom = (id: number) => {
    const room = roomOf(id);
    if (!room) return;
    room.leave(id);
    if (!room.members.size) rooms.delete(room.code);
  };

  function parseSettings(value: unknown, solo: boolean): RoomSettings | string {
    const s = (value ?? {}) as Record<string, unknown>, limit = getSettings().maxPlayersPerRoom;
    if (!isTrackId(s.track)) return 'Choose a track.';
    if (!Number.isInteger(s.laps) || (s.laps as number) < 1 || (s.laps as number) > MAX_LAPS) return `Choose 1 to ${MAX_LAPS} laps.`;
    if (solo) return { track: s.track, laps: s.laps as number, maxPlayers: 1 };
    if (!Number.isInteger(s.maxPlayers) || (s.maxPlayers as number) < MIN_PLAYERS || (s.maxPlayers as number) > limit) return `Choose ${MIN_PLAYERS} to ${limit} players.`;
    return { track: s.track, laps: s.laps as number, maxPlayers: s.maxPlayers as number };
  }

  io.use((socket, next) => {
    const token = redeemTicket(socket.handshake.auth.ticket) ?? readCookie(socket.handshake.headers.cookie, COOKIES.player);
    const player = playerFromToken(token);
    if (!player) return next(new Error('signed-out'));
    socket.data.playerId = player.id;
    socket.data.token = token!;
    next();
  });

  io.on('connection', (socket) => {
    const { playerId: id, token } = socket.data;
    const older = sockets.get(id);
    sockets.set(id, socket);
    if (older) {
      older.emit('session:ended', 'You opened the game somewhere else.');
      older.disconnect(true);
    }
    touch(id);
    roomOf(id)?.reconnect(id);
    socket.emit('room:state', roomOf(id)?.state() ?? null);

    // A client may send bursts after a stall, but not flood the server.
    let allowance = 300, refilled = Date.now();
    socket.use((_, next) => {
      const now = Date.now();
      allowance = Math.min(300, allowance + (now - refilled) * 0.06);
      refilled = now;
      if (allowance < 1) return; // drop it
      allowance--;
      next();
    });

    /** Runs a request and always answers it, whatever the client sent. */
    const answer = <T>(ack: unknown, work: () => Reply<T>) => {
      let reply: Reply<T>;
      try { reply = work(); } catch (error) {
        console.error(error);
        reply = fail('Something went wrong. Try again.');
      }
      if (typeof ack === 'function') ack(reply);
    };
    const inRoom = <T>(work: (room: Room) => Reply<T>): Reply<T> => {
      const room = roomOf(id);
      return room ? work(room) : fail('You are not in a room.');
    };
    const withPlayer = <T>(work: (p: Player) => Reply<T>): Reply<T> => {
      const player = playerFromToken(token);
      return player ? work(player) : fail('Sign in again to continue.');
    };

    socket.on('time', (ack) => { if (typeof ack === 'function') ack(Date.now()); });

    socket.on('room:create', (data, ack) => answer(ack, () => withPlayer((player) => {
      const solo = data?.mode === 'solo';
      const settings = parseSettings(data?.settings, solo), game = getSettings();
      if (typeof settings === 'string') return fail(settings);
      if (game.maintenance) return fail('The game is closed for maintenance. Try again later.');
      if (rooms.size >= game.maxRooms) return fail('All rooms are in use. Try again in a few minutes.');
      leaveRoom(id);
      const room = new Room(newCode(), solo ? 'solo' : 'multi', settings, host);
      rooms.set(room.code, room);
      room.join(player);
      if (solo) room.start(id);
      return { ok: true, room: room.state() };
    })));

    socket.on('room:join', (data, ack) => answer(ack, () => withPlayer((player) => {
      const room = rooms.get(String(data?.code ?? '').trim().toUpperCase());
      if (!room) return fail('No room has that code.');
      if (getSettings().maintenance && !room.members.has(id)) return fail('The game is closed for maintenance. Try again later.');
      const current = roomOf(id);
      if (current !== room) {
        // Only leave the current room when the new one accepts the player.
        const reply = room.join(player);
        if (!reply.ok) return reply;
        if (current) {
          current.leave(id);
          if (!current.members.size) rooms.delete(current.code);
          socket.emit('room:state', room.state());
        }
      }
      return { ok: true, room: room.state() };
    })));

    socket.on('room:leave', (ack) => answer(ack, () => { leaveRoom(id); return { ok: true }; }));
    socket.on('room:ready', (data, ack) => answer(ack, () => inRoom((r) => r.setReady(id, data?.ready))));
    socket.on('room:kick', (data, ack) => answer(ack, () => inRoom((r) => r.kick(id, data?.id))));
    socket.on('room:start', (ack) => answer(ack, () => inRoom((r) => (getSettings().maintenance ? fail('The game is closed for maintenance.') : r.start(id)))));
    socket.on('room:again', (ack) => answer(ack, () => inRoom((r) => (getSettings().maintenance && r.mode === 'solo' ? fail('The game is closed for maintenance.') : r.again(id)))));
    socket.on('room:settings', (data, ack) => answer(ack, () => inRoom((r) => {
      const settings = parseSettings(data, r.mode === 'solo');
      return typeof settings === 'string' ? fail(settings) : r.setSettings(id, settings);
    })));
    socket.on('room:loadout', (data, ack) => answer(ack, () => {
      const loadout = parseLoadout(data);
      if (!loadout) return fail('That vehicle is not available.');
      const room = roomOf(id), reply = room?.setLoadout(id, loadout) ?? { ok: true as const };
      if (reply.ok) saveLoadout(id, loadout);
      return reply;
    }));
    socket.on('race:loaded', (data) => roomOf(id)?.loaded(id, data?.raceId));
    socket.on('race:move', (data) => roomOf(id)?.move(id, data));
    socket.on('race:reset', (ack) => answer(ack, () => inRoom((r) => r.reset(id))));

    socket.on('disconnect', () => {
      if (sockets.get(id) !== socket) return; // replaced by a newer connection
      sockets.delete(id);
      touch(id);
      roomOf(id)?.lost(id);
    });
  });

  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      try {
        room.tick(now);
        if (!room.members.size) rooms.delete(room.code);
        else if (room.phase === 'racing') {
          const snapshot = { t: now, players: room.frames() };
          for (const id of room.members.keys()) sockets.get(id)?.volatile.emit('race:snapshot', snapshot);
        }
      } catch (error) { console.error(`Room ${room.code}`, error); }
    }
  }, 50);

  setHub({
    onlineIds: () => [...sockets.keys()],
    rooms: () => [...rooms.values()].map((r) => ({
      code: r.code, mode: r.mode, phase: r.phase, startAt: r.startAt, ...r.settings,
      players: [...r.members.values()].map((m) => ({ id: m.id, name: m.name, connected: m.lostAt === null, host: m.id === r.hostId })),
      frames: r.phase === 'racing' || r.phase === 'countdown' ? r.frames() : [],
    })),
    closeRoom: (code) => {
      const room = rooms.get(code);
      if (!room) return false;
      rooms.delete(code);
      for (const id of room.members.keys()) sockets.get(id)?.emit('room:removed', 'An admin closed this room.');
      return true;
    },
    removePlayer: (id, reason) => {
      leaveRoom(id);
      const socket = sockets.get(id);
      socket?.emit('session:ended', reason);
      socket?.disconnect(true);
    },
    playerChanged: (id, { username, loadout }) => {
      const room = roomOf(id);
      if (username) room?.setName(id, username);
      if (loadout) room?.setLoadout(id, loadout);
    },
  });

  return { io, stop: () => { clearInterval(timer); void io.close(); } };
}
