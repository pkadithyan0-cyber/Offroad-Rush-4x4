// SQLite database, using the driver built into Node. The file is created on first use.
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT,
  loadout TEXT NOT NULL,
  banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('player', 'admin')),
  subject_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_subject ON sessions (kind, subject_id);
CREATE TABLE IF NOT EXISTS races (
  id TEXT PRIMARY KEY,
  track TEXT NOT NULL,
  laps INTEGER NOT NULL,
  mode TEXT NOT NULL,
  room_code TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS races_ended ON races (ended_at DESC);
CREATE TABLE IF NOT EXISTS race_results (
  race_id TEXT NOT NULL REFERENCES races (id) ON DELETE CASCADE,
  player_id INTEGER REFERENCES players (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  vehicle TEXT NOT NULL,
  position INTEGER NOT NULL,
  time REAL,
  best_lap REAL,
  top_speed REAL NOT NULL,
  average_speed REAL NOT NULL,
  resets INTEGER NOT NULL,
  out TEXT,
  PRIMARY KEY (race_id, position)
);
CREATE INDEX IF NOT EXISTS results_player ON race_results (player_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  admin TEXT NOT NULL,
  action TEXT NOT NULL
);
`;

// Kept on globalThis because Next.js bundles its API routes separately from the server.
const shared = globalThis as typeof globalThis & { __offroadDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (shared.__offroadDb) return shared.__offroadDb;
  const file = resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATABASE_FILE || 'data/offroad.db');
  mkdirSync(dirname(file), { recursive: true });
  const database = new DatabaseSync(file);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  database.exec(SCHEMA);
  return (shared.__offroadDb = database);
}

export const all = <T>(sql: string, ...args: SQLInputValue[]) => db().prepare(sql).all(...args) as T[];
export const one = <T>(sql: string, ...args: SQLInputValue[]) => db().prepare(sql).get(...args) as T | undefined;
export const run = (sql: string, ...args: SQLInputValue[]) => db().prepare(sql).run(...args);

export function transaction(work: () => void) {
  db().exec('BEGIN IMMEDIATE');
  try {
    work();
    db().exec('COMMIT');
  } catch (error) {
    db().exec('ROLLBACK');
    throw error;
  }
}
