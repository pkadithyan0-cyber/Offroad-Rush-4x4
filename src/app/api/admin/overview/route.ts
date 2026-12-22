import { all, one } from '@/server/db';
import { requireAdmin, route } from '@/server/http';
import { hub } from '@/server/hub';

const count = (sql: string, ...args: number[]) => one<{ n: number }>(sql, ...args)!.n;

/** Totals and live rooms. The dashboard asks for this once a second. */
export const GET = route(async () => {
  await requireAdmin();
  const day = Date.now() - 86_400_000, rooms = hub().rooms();
  return {
    totals: {
      players: count('SELECT COUNT(*) AS n FROM players'),
      registered: count('SELECT COUNT(*) AS n FROM players WHERE password_hash IS NOT NULL'),
      newToday: count('SELECT COUNT(*) AS n FROM players WHERE created_at > ?', day),
      online: hub().onlineIds().length,
      rooms: rooms.length,
      racing: rooms.filter((r) => r.phase === 'racing' || r.phase === 'countdown').length,
      races: count('SELECT COUNT(*) AS n FROM races'),
      racesToday: count('SELECT COUNT(*) AS n FROM races WHERE ended_at > ?', day),
    },
    rooms,
    now: Date.now(),
    log: all('SELECT id, at, admin, action FROM admin_log ORDER BY id DESC LIMIT 12'),
  };
});
