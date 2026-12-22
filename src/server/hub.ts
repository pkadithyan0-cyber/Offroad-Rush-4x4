// The link between the game server and the Next.js API routes. Both run in one process,
// but Next.js bundles its own copy of each module, so the live game is shared here.
import type { PlayerFrame, RoomMode, RoomPhase } from '@/shared/protocol';
import type { TrackId } from '@/shared/tracks';
import type { Loadout } from '@/shared/vehicles';

export interface LiveRoom {
  code: string; mode: RoomMode; phase: RoomPhase; track: TrackId; laps: number; maxPlayers: number; startAt: number | null;
  players: { id: number; name: string; connected: boolean; host: boolean }[];
  frames: PlayerFrame[];
}
export interface GameHub {
  onlineIds(): number[];
  rooms(): LiveRoom[];
  closeRoom(code: string): boolean;
  /** Ends the player's connection, for example after a ban. */
  removePlayer(id: number, reason: string): void;
  /** Applies a changed name or vehicle to the room the player is in. */
  playerChanged(id: number, change: { username?: string; loadout?: Loadout }): void;
}

const shared = globalThis as typeof globalThis & { __offroadHub?: GameHub };
export const setHub = (hub: GameHub) => { shared.__offroadHub = hub; };
export function hub(): GameHub {
  if (!shared.__offroadHub) throw new Error('The game server is not running. Start it with "npm run dev" or "npm start".');
  return shared.__offroadHub;
}
