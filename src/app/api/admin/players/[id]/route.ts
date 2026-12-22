import { checkUsername, endAllSessions, rename } from '@/server/auth';
import { one, run } from '@/server/db';
import { ApiError, body, logAdmin, requireAdmin, route } from '@/server/http';
import { hub } from '@/server/hub';

type Context = { params: Promise<{ id: string }> };

async function find({ params }: Context) {
  const player = one<{ id: number; username: string }>('SELECT id, username FROM players WHERE id = ?', Number((await params).id) || 0);
  if (!player) throw new ApiError(404, 'That player no longer exists.');
  return player;
}

export const PATCH = route<Context>(async (request, context) => {
  const admin = await requireAdmin(), player = await find(context), change = await body(request);
  if (typeof change.banned === 'boolean') {
    run('UPDATE players SET banned = ? WHERE id = ?', change.banned ? 1 : 0, player.id);
    if (change.banned) {
      endAllSessions('player', player.id);
      hub().removePlayer(player.id, 'An admin banned this account.');
    }
    logAdmin(admin.username, `${change.banned ? 'Banned' : 'Unbanned'} ${player.username}`);
  }
  if (change.kick === true) {
    hub().removePlayer(player.id, 'An admin removed you from the game.');
    logAdmin(admin.username, `Kicked ${player.username}`);
  }
  if ('username' in change) {
    const name = checkUsername(change.username);
    if (!name) throw new ApiError(400, 'Use 3 to 16 letters, numbers, spaces, - or _.');
    if (!rename(player.id, name)) throw new ApiError(409, 'That name is already taken.');
    hub().playerChanged(player.id, { username: name });
    logAdmin(admin.username, `Renamed ${player.username} to ${name}`);
  }
});

export const DELETE = route<Context>(async (_, context) => {
  const admin = await requireAdmin(), player = await find(context);
  hub().removePlayer(player.id, 'An admin deleted this account.');
  endAllSessions('player', player.id);
  // Other players keep their race history, without this player's name.
  run(`UPDATE race_results SET name = 'Deleted player' WHERE player_id = ?`, player.id);
  run('DELETE FROM players WHERE id = ?', player.id);
  logAdmin(admin.username, `Deleted ${player.username}`);
});
