// Shared helpers for the API routes: errors, sign-in cookies, limits and permissions.
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { adminFromToken, COOKIES, createSession, endSession, playerFromToken, SESSION_SECONDS, type SessionKind } from './auth';
import { GAME_SERVER } from '@/shared/online';
import { run } from './db';
import { trustedOrigin } from './tickets';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Handler<C> = (request: Request, context: C) => Promise<unknown> | unknown;

/** Wraps a route: returns JSON, reports errors, and blocks changes sent from other websites. */
export function route<C = unknown>(handler: Handler<C>) {
  return async (request: Request, context: C) => {
    try {
      if (request.method !== 'GET') {
        const origin = request.headers.get('origin');
        if (origin && !trustedOrigin(origin, request.headers.get('host'))) throw new ApiError(403, 'This request came from another website.');
      }
      return NextResponse.json((await handler(request, context)) ?? { ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
      console.error(error);
      return NextResponse.json({ error: 'Something went wrong on the server.' }, { status: 500 });
    }
  };
}

export async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 10_000) throw new ApiError(413, 'That is too much data.');
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* reported below */ }
  throw new ApiError(400, 'The request was not valid.');
}

const attempts = new Map<string, { count: number; until: number }>();
/** Allows a number of tries per address in a period. */
export function limit(request: Request, action: string, max: number, minutes: number) {
  const now = Date.now(), key = `${action}|${request.headers.get('x-client-ip')}`;
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  let entry = attempts.get(key);
  if (!entry || entry.until < now) attempts.set(key, (entry = { count: 0, until: now + minutes * 60_000 }));
  if (++entry.count > max) throw new ApiError(429, 'Too many tries. Wait a few minutes and try again.');
}

export async function openSession(request: Request, kind: SessionKind, id: number) {
  const secure = request.headers.get('x-forwarded-proto') === 'https' || new URL(request.url).protocol === 'https:';
  (await cookies()).set(COOKIES[kind], createSession(kind, id), { httpOnly: true, sameSite: kind === 'admin' ? 'strict' : 'lax', secure, path: '/', maxAge: SESSION_SECONDS[kind] });
}
export async function closeSession(kind: SessionKind) {
  const jar = await cookies(), token = jar.get(COOKIES[kind])?.value;
  if (token) endSession(token);
  jar.delete(COOKIES[kind]);
}

export const currentPlayer = async () => playerFromToken((await cookies()).get(COOKIES.player)?.value);
export async function currentAdmin(): Promise<{ username: string } | null> {
  const token = (await cookies()).get(COOKIES.admin)?.value;
  if (!GAME_SERVER) return adminFromToken(token);
  // This page is not on the game server, so ask it.
  if (!token || !/^[\w-]+$/.test(token)) return null;
  const reply = await fetch(`${GAME_SERVER}/api/admin/me`, { headers: { cookie: `${COOKIES.admin}=${token}` }, cache: 'no-store' }).catch(() => null);
  return reply?.ok ? await reply.json() as { username: string } : null;
}
export async function requirePlayer() {
  const player = await currentPlayer();
  if (!player) throw new ApiError(401, 'Sign in to continue.');
  return player;
}
export async function requireAdmin() {
  const admin = await currentAdmin();
  if (!admin) throw new ApiError(401, 'Admin sign-in required.');
  return admin;
}
export const logAdmin = (admin: string, action: string) => { run('INSERT INTO admin_log (at, admin, action) VALUES (?, ?, ?)', Date.now(), admin, action); };
