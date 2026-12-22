import { COOKIES, createGuest, playerFromToken } from '@/server/auth';
import { ApiError, currentPlayer, limit, openSession, route } from '@/server/http';
import { profileOf } from '@/server/results';
import { getSettings } from '@/server/settings';
import { cookies } from 'next/headers';

export const POST = route(async (request) => {
  const current = await currentPlayer();
  if (current) return { profile: profileOf(current) };
  if (!getSettings().guestsAllowed) throw new ApiError(403, 'Create an account or sign in to play.');
  limit(request, 'guest', 30, 60);
  await openSession(request, 'player', createGuest());
  return { profile: profileOf(playerFromToken((await cookies()).get(COOKIES.player)?.value)!) };
});
