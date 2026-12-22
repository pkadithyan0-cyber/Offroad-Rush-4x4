// Every message between the browser and the server.
import type { TrackId } from './tracks';
import type { Loadout, VehicleId } from './vehicles';
import type { Pose } from './world';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const MAX_LAPS = 5;
/** A race is over for everyone as soon as this many players have finished. */
export const QUALIFY = 3;
export const SEND_RATE = 20; // position updates per second

export type RoomMode = 'solo' | 'multi';
export type RoomPhase = 'lobby' | 'loading' | 'countdown' | 'racing' | 'results';
export interface RoomSettings { track: TrackId; laps: number; maxPlayers: number }

export interface RoomPlayer { id: number; name: string; loadout: Loadout; ready: boolean; connected: boolean; loaded: boolean; slot: number }

export interface RaceResult {
  id: number; name: string; vehicle: VehicleId; position: number;
  time: number | null; bestLap: number | null; topSpeed: number; averageSpeed: number; resets: number;
  /** Why there is no finishing time. */
  out: 'left' | 'time' | null;
}

export interface RoomState {
  code: string; mode: RoomMode; phase: RoomPhase; hostId: number; settings: RoomSettings; players: RoomPlayer[];
  /** Changes with every new race. */
  raceId: string | null;
  /** Server clock, in ms. Set once the countdown starts. */
  startAt: number | null;
  results: RaceResult[] | null;
}

/** x, y, z, qx, qy, qz, qw, steer, flags (1 = braking) */
export type Motion = [number, number, number, number, number, number, number, number, number];
/** Player id, movement, race progress, finish time in seconds (or null), respawn counter. */
export type PlayerFrame = [id: number, motion: Motion, progress: number, finish: number | null, epoch: number];
export interface Snapshot { t: number; players: PlayerFrame[] }

export type Reply<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Ack<T = object> = (reply: Reply<T>) => void;

export interface ClientEvents {
  'time': (ack: (serverTime: number) => void) => void;
  'room:create': (data: { mode: RoomMode; settings: RoomSettings }, ack: Ack<{ room: RoomState }>) => void;
  'room:join': (data: { code: string }, ack: Ack<{ room: RoomState }>) => void;
  'room:leave': (ack: Ack) => void;
  'room:ready': (data: { ready: boolean }, ack: Ack) => void;
  'room:loadout': (data: Loadout, ack: Ack) => void;
  'room:settings': (data: RoomSettings, ack: Ack) => void;
  'room:kick': (data: { id: number }, ack: Ack) => void;
  'room:start': (ack: Ack) => void;
  'room:again': (ack: Ack) => void;
  'race:loaded': (data: { raceId: string }) => void;
  'race:move': (data: { epoch: number; motion: Motion }) => void;
  'race:reset': (ack: Ack<{ pose: Pose; epoch: number }>) => void;
}
export interface ServerEvents {
  'room:state': (room: RoomState | null) => void;
  /** The player is no longer in the room, and why. */
  'room:removed': (reason: string) => void;
  'race:snapshot': (snapshot: Snapshot) => void;
  /** The server refused a movement and puts the player back. */
  'race:correct': (data: { pose: Pose; epoch: number }) => void;
  'notice': (message: string) => void;
  'session:ended': (reason: string) => void;
}

export interface Profile {
  id: number; username: string; guest: boolean; loadout: Loadout; createdAt: number;
  stats: { races: number; wins: number; podiums: number; finished: number; bestLaps: { track: TrackId; bestLap: number }[] };
}
