import { all, one } from '@/server/db';
import { requireAdmin, route } from '@/server/http';
import { hub } from '@/server/hub';

const PAGE = 25;

export const GET = route(async (request) => {
  await requireAdmin();
  const query = new URL(request.url).searchParams;
  const page = Math.max(0, Math.trunc(Number(query.get('page')) || 0));
  const like = `%${(query.get('q') ?? '').trim().slice(0, 40).replace(/[\\%_]/g, '\\$&')}%`;
  const online = new Set(hub().onlineIds());
  const players = all<{ id: number; username: string; guest: number; banned: number; createdAt: number; lastSeen: number; races: number }>(
    `SELECT p.id, p.username, p.password_hash IS NULL AS guest, p.banned, p.created_at AS createdAt, p.last_seen AS lastSeen,
       (SELECT COUNT(*) FROM race_results x WHERE x.player_id = p.id) AS races
     FROM players p WHERE p.username LIKE ? ESCAPE '\\' ORDER BY p.last_seen DESC, p.id DESC LIMIT ? OFFSET ?`, like, PAGE, page * PAGE);
  return {
    total: one<{ n: number }>(`SELECT COUNT(*) AS n FROM players WHERE username LIKE ? ESCAPE '\\'`, like)!.n, pageSize: PAGE,
    players: players.map((p) => ({ ...p, guest: !!p.guest, banned: !!p.banned, online: online.has(p.id) })),
  };
});
