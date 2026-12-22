// Race history, statistics and the leaderboard.
import type { Profile, RaceResult, RoomMode } from '@/shared/protocol';
import type { TrackId } from '@/shared/tracks';
import type { VehicleId } from '@/shared/vehicles';
import type { Player } from './auth';
import { all, one, run, transaction } from './db';

export interface FinishedRace { id: string; track: TrackId; laps: number; mode: RoomMode; code: string; startedAt: number; endedAt: number; results: RaceResult[] }

export function saveRace(race: FinishedRace) {
  transaction(() => {
    run('INSERT INTO races (id, track, laps, mode, room_code, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      race.id, race.track, race.laps, race.mode, race.code, race.startedAt, race.endedAt);
    for (const r of race.results) {
      const exists = one('SELECT 1 FROM players WHERE id = ?', r.id); // an admin may have deleted them during the race
      run(`INSERT INTO race_results (race_id, player_id, name, vehicle, position, time, best_lap, top_speed, average_speed, resets, out)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      race.id, exists ? r.id : null, r.name, r.vehicle, r.position, r.time, r.bestLap, r.topSpeed, r.averageSpeed, r.resets, r.out);
    }
  });
}

/** Wins and podiums only count against at least one other player. */
const VERSUS = `r.mode = 'multi' AND (SELECT COUNT(*) FROM race_results o WHERE o.race_id = r.id) > 1`;

export function profileOf(player: Player): Profile {
  const s = one<{ races: number; wins: number; podiums: number; finished: number }>(
    `SELECT COUNT(*) AS races,
       COALESCE(SUM(x.position = 1 AND x.time IS NOT NULL AND ${VERSUS}), 0) AS wins,
       COALESCE(SUM(x.position <= 3 AND x.time IS NOT NULL AND ${VERSUS}), 0) AS podiums,
       COUNT(x.time) AS finished
     FROM race_results x JOIN races r ON r.id = x.race_id WHERE x.player_id = ?`, player.id)!;
  const bestLaps = all<{ track: TrackId; bestLap: number }>(
    `SELECT r.track, MIN(x.best_lap) AS bestLap FROM race_results x JOIN races r ON r.id = x.race_id
     WHERE x.player_id = ? AND x.best_lap IS NOT NULL GROUP BY r.track`, player.id);
  return {
    id: player.id, username: player.username, guest: player.guest, loadout: player.loadout, createdAt: player.createdAt,
    stats: { ...s, bestLaps: bestLaps.map((b) => ({ ...b })) },
  };
}

export interface LeaderRow { id: number; name: string; vehicle: VehicleId | null; value: number; races: number }

export function leaderboard(by: 'lap' | 'wins', track: TrackId, limit = 50): LeaderRow[] {
  if (by === 'wins') {
    return all<LeaderRow>(
      `SELECT p.id, p.username AS name, NULL AS vehicle, SUM(x.position = 1 AND x.time IS NOT NULL) AS value, COUNT(*) AS races
       FROM race_results x JOIN races r ON r.id = x.race_id JOIN players p ON p.id = x.player_id
       WHERE p.banned = 0 AND ${VERSUS}
       GROUP BY p.id HAVING value > 0 ORDER BY value DESC, races ASC LIMIT ?`, limit);
  }
  // SQLite returns the other columns from the row that holds the MIN.
  return all<LeaderRow>(
    `SELECT p.id, p.username AS name, x.vehicle, MIN(x.best_lap) AS value, COUNT(*) AS races
     FROM race_results x JOIN races r ON r.id = x.race_id JOIN players p ON p.id = x.player_id
     WHERE p.banned = 0 AND r.track = ? AND x.best_lap IS NOT NULL
     GROUP BY p.id ORDER BY value ASC LIMIT ?`, track, limit);
}

export interface RaceRow { id: string; track: TrackId; laps: number; mode: RoomMode; code: string; startedAt: number; endedAt: number; results: (Omit<RaceResult, 'id'> & { id: number | null })[] }

export function raceHistory({ playerId, limit, offset }: { playerId?: number; limit: number; offset: number }) {
  const where = playerId ? 'WHERE id IN (SELECT race_id FROM race_results WHERE player_id = ?)' : '';
  const args = playerId ? [playerId] : [];
  const total = one<{ n: number }>(`SELECT COUNT(*) AS n FROM races ${where}`, ...args)!.n;
  const races = all<Omit<RaceRow, 'results'>>(
    `SELECT id, track, laps, mode, room_code AS code, started_at AS startedAt, ended_at AS endedAt FROM races ${where} ORDER BY ended_at DESC LIMIT ? OFFSET ?`, ...args, limit, offset);
  return {
    total,
    races: races.map((r): RaceRow => ({
      ...r,
      results: all(`SELECT player_id AS id, name, vehicle, position, time, best_lap AS bestLap, top_speed AS topSpeed, average_speed AS averageSpeed, resets, out
                    FROM race_results WHERE race_id = ? ORDER BY position`, r.id),
    })),
  };
}
