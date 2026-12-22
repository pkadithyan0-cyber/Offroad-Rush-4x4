import { checkUsername, playerFromToken, rename, saveLoadout, COOKIES } from '@/server/auth';
import { ApiError, body, currentPlayer, requirePlayer, route } from '@/server/http';
import { hub } from '@/server/hub';
import { profileOf } from '@/server/results';
import { parseLoadout } from '@/shared/vehicles';
import { cookies } from 'next/headers';

export const GET = route(async () => {
  const player = await currentPlayer();
  return { profile: player && profileOf(player) };
});

export const PATCH = route(async (request) => {
  const player = await requirePlayer();
  const change = await body(request);
  if ('username' in change) {
    const name = checkUsername(change.username);
    if (!name) throw new ApiError(400, 'Use 3 to 16 letters, numbers, spaces, - or _ for your name.');
    if (!rename(player.id, name)) throw new ApiError(409, 'That name is already taken.');
    hub().playerChanged(player.id, { username: name });
  }
  if ('loadout' in change) {
    const loadout = parseLoadout(change.loadout);
    if (!loadout) throw new ApiError(400, 'That vehicle is not available.');
    saveLoadout(player.id, loadout);
    hub().playerChanged(player.id, { loadout });
  }
  return { profile: profileOf(playerFromToken((await cookies()).get(COOKIES.player)?.value)!) };
});
