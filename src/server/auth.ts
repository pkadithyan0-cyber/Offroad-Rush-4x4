// Accounts, passwords and sign-in sessions.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DEFAULT_LOADOUT, PAINTS, parseLoadout, type Loadout, type PaintId } from '@/shared/vehicles';
import { one, run } from './db';

export type SessionKind = 'player' | 'admin';
export const COOKIES: Record<SessionKind, string> = { player: 'offroad_session', admin: 'offroad_admin' };
export const SESSION_SECONDS: Record<SessionKind, number> = { player: 60 * 60 * 24 * 60, admin: 60 * 60 * 8 };

export interface Player { id: number; username: string; guest: boolean; banned: boolean; loadout: Loadout; createdAt: number }
export interface Admin { id: number; username: string }
interface PlayerRow { id: number; username: string; password_hash: string | null; loadout: string; banned: number; created_at: number }

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await scryptAsync(password, salt, 64)).toString('base64')}`;
}
export async function checkPassword(password: string, stored: string | null | undefined) {
  // Do the same work when the account does not exist, so that timing reveals nothing.
  const [salt, hash] = (stored ?? `${'A'.repeat(22)}==:${'A'.repeat(86)}==`).split(':').map((s) => Buffer.from(s, 'base64'));
  const actual = await scryptAsync(password, salt, 64);
  return timingSafeEqual(actual, hash) && !!stored;
}

export function checkUsername(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const clean = name.trim().replace(/\s+/g, ' ');
  return /^[A-Za-z0-9][A-Za-z0-9 _-]{1,14}[A-Za-z0-9]$/.test(clean) ? clean : null;
}
export const validPassword = (p: unknown): p is string => typeof p === 'string' && p.length >= 8 && p.length <= 200;

const toPlayer = (r: PlayerRow): Player => ({
  id: r.id, username: r.username, guest: r.password_hash === null, banned: !!r.banned,
  loadout: parseLoadout(JSON.parse(r.loadout)) ?? DEFAULT_LOADOUT, createdAt: r.created_at,
});

// ---------- Sessions ----------
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export function createSession(kind: SessionKind, subjectId: number) {
  const token = randomBytes(32).toString('base64url');
  run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  run('INSERT INTO sessions (token_hash, kind, subject_id, expires_at) VALUES (?, ?, ?, ?)', digest(token), kind, subjectId, Date.now() + SESSION_SECONDS[kind] * 1000);
  return token;
}
export const endSession = (token: string) => { run('DELETE FROM sessions WHERE token_hash = ?', digest(token)); };
export const endAllSessions = (kind: SessionKind, id: number) => { run('DELETE FROM sessions WHERE kind = ? AND subject_id = ?', kind, id); };

export function playerFromToken(token: string | undefined): Player | null {
  if (!token) return null;
  const row = one<PlayerRow>(
    `SELECT p.* FROM sessions s JOIN players p ON p.id = s.subject_id
     WHERE s.token_hash = ? AND s.kind = 'player' AND s.expires_at > ? AND p.banned = 0`, digest(token), Date.now());
  return row ? toPlayer(row) : null;
}
export function adminFromToken(token: string | undefined): Admin | null {
  if (!token) return null;
  return one<Admin>(
    `SELECT a.id, a.username FROM sessions s JOIN admins a ON a.id = s.subject_id
     WHERE s.token_hash = ? AND s.kind = 'admin' AND s.expires_at > ?`, digest(token), Date.now()) ?? null;
}

// ---------- Players ----------
const nameTaken = (name: string, exceptId = 0) => !!one('SELECT 1 FROM players WHERE username = ? AND id <> ?', name, exceptId);

export function createGuest() {
  let name: string;
  do name = `Driver ${randomInt(1000, 999999)}`; while (nameTaken(name));
  // Different colours make guests easy to tell apart.
  const paints = Object.keys(PAINTS) as PaintId[];
  return addPlayer(name, null, { ...DEFAULT_LOADOUT, paint: paints[randomInt(paints.length)] });
}
function addPlayer(name: string, hash: string | null, loadout = DEFAULT_LOADOUT) {
  const now = Date.now();
  return Number(run('INSERT INTO players (username, password_hash, loadout, created_at, last_seen) VALUES (?, ?, ?, ?, ?)', name, hash, JSON.stringify(loadout), now, now).lastInsertRowid);
}

/** Creates an account. A guest who registers keeps their results and garage. */
export async function register(name: string, password: string, guest: Player | null): Promise<number | null> {
  const hash = await hashPassword(password);
  if (nameTaken(name, guest?.id)) return null; // checked after hashing, right before writing
  if (!guest) return addPlayer(name, hash);
  run('UPDATE players SET username = ?, password_hash = ? WHERE id = ?', name, hash, guest.id);
  return guest.id;
}
export async function signIn(name: string, password: string): Promise<Player | null> {
  const row = one<PlayerRow>('SELECT * FROM players WHERE username = ?', name.trim());
  return (await checkPassword(password, row?.password_hash)) && row ? toPlayer(row) : null;
}
export async function signInAdmin(name: string, password: string): Promise<Admin | null> {
  const row = one<Admin & { password_hash: string }>('SELECT * FROM admins WHERE username = ?', name.trim());
  return (await checkPassword(password, row?.password_hash)) && row ? { id: row.id, username: row.username } : null;
}
export function rename(id: number, name: string) {
  if (nameTaken(name, id)) return false;
  run('UPDATE players SET username = ? WHERE id = ?', name, id);
  return true;
}
export const saveLoadout = (id: number, loadout: Loadout) => { run('UPDATE players SET loadout = ? WHERE id = ?', JSON.stringify(loadout), id); };
export const touch = (id: number) => { run('UPDATE players SET last_seen = ? WHERE id = ?', Date.now(), id); };

/** Creates or updates the admin from ADMIN_USERNAME and ADMIN_PASSWORD. */
export async function ensureAdmin() {
  const username = process.env.ADMIN_USERNAME?.trim() || 'admin', password = process.env.ADMIN_PASSWORD;
  const existing = one<{ id: number; password_hash: string }>('SELECT id, password_hash FROM admins WHERE username = ?', username);
  if (!password) {
    if (!one('SELECT 1 FROM admins')) console.warn('No admin account yet. Set ADMIN_USERNAME and ADMIN_PASSWORD in .env, then restart.');
    return;
  }
  if (password.length < 8) throw new Error('ADMIN_PASSWORD must have at least 8 characters.');
  if (!existing) run('INSERT INTO admins (username, password_hash) VALUES (?, ?)', username, await hashPassword(password));
  else if (!(await checkPassword(password, existing.password_hash))) {
    run('UPDATE admins SET password_hash = ? WHERE id = ?', await hashPassword(password), existing.id);
    endAllSessions('admin', existing.id);
  }
}
