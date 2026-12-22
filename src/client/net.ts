'use client';
// The live connection to the game server, and signing in.
import { io, type Socket } from 'socket.io-client';
import type { ClientEvents, Profile, Reply, RoomState, ServerEvents } from '@/shared/protocol';
import { GAME_SERVER } from '@/shared/online';
import { api } from './api';
import { notify, store } from './store';

let socket: Socket<ServerEvents, ClientEvents> | null = null;
let clockOffset = 0; // server clock minus this device's clock

export const serverNow = () => performance.timeOrigin + performance.now() + clockOffset;

/** Uses the quickest of several replies, which gives the best estimate. */
async function syncClock(s: Socket<ServerEvents, ClientEvents>) {
  let best = Infinity;
  for (let i = 0; i < 6; i++) {
    const sent = performance.now();
    const time = await s.timeout(3000).emitWithAck('time').catch(() => null);
    const trip = performance.now() - sent;
    if (time !== null && trip < best) {
      best = trip;
      clockOffset = time + trip / 2 - (performance.timeOrigin + performance.now());
    }
    await new Promise((r) => setTimeout(r, 120));
  }
}

/** Browsers do not send the sign-in cookie to another address, so each connection asks for a pass first. */
async function getTicket(send: (auth: { ticket?: string }) => void) {
  for (;;) {
    try { return send(await api<{ ticket: string }>('ticket', 'POST')); } catch (error) {
      if ((error as { status?: number }).status === 401) return send({}); // signed out
    }
    await new Promise((r) => setTimeout(r, 2000));
    if (!socket) return;
  }
}

export function connect(): Socket<ServerEvents, ClientEvents> {
  if (socket) return socket;
  store.set({ connection: 'connecting', ended: null });
  const s = (socket = GAME_SERVER ? io(GAME_SERVER, { transports: ['websocket', 'polling'], auth: (send) => void getTicket(send) }) : io({ transports: ['websocket', 'polling'] }));
  s.on('connect', () => { store.set({ connection: 'on' }); void syncClock(s); });
  s.on('disconnect', () => { if (socket === s) store.set({ connection: 'connecting' }); });
  s.on('connect_error', (error) => {
    if (error.message !== 'signed-out') return;
    disconnect();
    store.set({ profile: null });
  });
  s.on('room:state', (room) => store.set({ room }));
  s.on('room:removed', (reason) => { store.set({ room: null }); notify(reason); });
  s.on('notice', notify);
  s.on('session:ended', (ended) => {
    disconnect();
    store.set({ ended });
    void loadProfile(false);
  });
  return s;
}
export function disconnect() {
  const s = socket;
  socket = null;
  s?.removeAllListeners();
  s?.disconnect();
  store.set({ connection: 'off', room: null });
}

/** Sends a request and waits for the answer. Throws with a message for the player. */
export async function ask<T>(send: (s: Socket<ServerEvents, ClientEvents>, ack: (r: Reply<T>) => void) => void): Promise<T> {
  const s = connect();
  const reply = await new Promise<Reply<T>>((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'The server did not answer. Check your connection.' }), 9000);
    send(s, (r) => { clearTimeout(timer); resolve(r); });
  });
  if (!reply.ok) throw new Error(reply.error);
  return reply;
}

export async function loadProfile(andConnect = true) {
  try {
    const { profile } = await api<{ profile: Profile | null }>('profile');
    store.set({ profile });
    if (profile && andConnect) connect();
  } catch { if (store.get().profile === undefined) store.set({ profile: null }); }
}
/** Makes sure there is a player, by creating a guest when needed. */
export async function ensurePlayer() {
  if (!store.get().profile) {
    const { profile } = await api<{ profile: Profile }>('auth/guest', 'POST');
    store.set({ profile });
  }
  connect();
}
export async function signIn(kind: 'login' | 'register', username: string, password: string) {
  const { profile } = await api<{ profile: Profile }>(`auth/${kind}`, 'POST', { username, password });
  const same = store.get().profile?.id === profile.id;
  if (!same) disconnect();
  store.set({ profile });
  connect();
}
export async function signOut() {
  disconnect();
  await api('auth/logout', 'POST');
  store.set({ profile: null });
}
export const setRoom = (room: RoomState | null) => store.set({ room });
