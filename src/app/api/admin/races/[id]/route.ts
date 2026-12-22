import { run } from '@/server/db';
import { ApiError, logAdmin, requireAdmin, route } from '@/server/http';

/** Removes a race, together with its times on the leaderboard. */
export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_, { params }) => {
  const admin = await requireAdmin(), { id } = await params;
  if (!run('DELETE FROM races WHERE id = ?', id).changes) throw new ApiError(404, 'That race no longer exists.');
  logAdmin(admin.username, `Deleted race ${id.slice(0, 8)}`);
});
