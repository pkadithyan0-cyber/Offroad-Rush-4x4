// Game settings that an admin can change while the server runs.
import { MAX_LAPS, MAX_PLAYERS, MIN_PLAYERS } from '@/shared/protocol';
import { all, run } from './db';

export interface GameSettings {
  /** Stops new races and rooms. Races in progress carry on. */
  maintenance: boolean;
  registrationOpen: boolean;
  guestsAllowed: boolean;
  maxRooms: number;
  maxPlayersPerRoom: number;
  defaultLaps: number;
}

const DEFAULTS: GameSettings = {
  maintenance: false, registrationOpen: true, guestsAllowed: true,
  maxRooms: 50, maxPlayersPerRoom: MAX_PLAYERS, defaultLaps: 2,
};
const RANGES: Partial<Record<keyof GameSettings, [number, number]>> = {
  maxRooms: [1, 500], maxPlayersPerRoom: [MIN_PLAYERS, MAX_PLAYERS], defaultLaps: [1, MAX_LAPS],
};

export function getSettings(): GameSettings {
  const saved = all<{ key: string; value: string }>('SELECT key, value FROM settings');
  return { ...DEFAULTS, ...Object.fromEntries(saved.filter((s) => Object.hasOwn(DEFAULTS, s.key)).map((s) => [s.key, JSON.parse(s.value)])) };
}

/** Saves the valid parts of a change. Returns an error message, or null. */
export function saveSettings(change: Record<string, unknown>): string | null {
  const entries = Object.entries(change);
  for (const [key, value] of entries) {
    if (!Object.hasOwn(DEFAULTS, key)) return `Unknown setting: ${key}`;
    const range = RANGES[key as keyof GameSettings];
    if (range) {
      if (!Number.isInteger(value) || (value as number) < range[0] || (value as number) > range[1]) return `${key} must be a whole number from ${range[0]} to ${range[1]}`;
    } else if (typeof value !== 'boolean') return `${key} must be on or off`;
  }
  for (const [key, value] of entries) {
    run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
  }
  return null;
}
