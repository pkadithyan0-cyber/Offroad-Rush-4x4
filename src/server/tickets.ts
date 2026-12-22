// Short passes that stand in for the sign-in cookie, which browsers do not send to another address.
import { randomBytes } from 'node:crypto';

const LIFETIME = 60_000;
// Kept on globalThis because Next.js bundles its API routes separately from the server.
const shared = globalThis as typeof globalThis & { __offroadTickets?: Map<string, { token: string; until: number }> };
const tickets = (shared.__offroadTickets ??= new Map());

export function createTicket(token: string) {
  const now = Date.now(), ticket = randomBytes(24).toString('base64url');
  for (const [key, t] of tickets) if (t.until < now) tickets.delete(key);
  tickets.set(ticket, { token, until: now + LIFETIME });
  return ticket;
}
/** Gives the session behind a pass. Each pass works once. */
export function redeemTicket(ticket: unknown) {
  if (typeof ticket !== 'string') return undefined;
  const found = tickets.get(ticket);
  tickets.delete(ticket);
  return found && found.until >= Date.now() ? found.token : undefined;
}

/** The other site that may use this server, such as the Vercel address. */
const allowed = () => (process.env.WEB_ORIGIN ?? '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
export function trustedOrigin(origin: string, host: string | null | undefined) {
  try { return new URL(origin).host === host || allowed().includes(origin); } catch { return false; }
}
export const webOrigins = allowed;
