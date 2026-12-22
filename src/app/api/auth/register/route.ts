import { checkUsername, playerFromToken, register, validPassword } from '@/server/auth';
import { ApiError, body, currentPlayer, limit, openSession, route } from '@/server/http';
import { hub } from '@/server/hub';
import { getSettings } from '@/server/settings';
import { profileOf } from '@/server/results';
import { cookies } from 'next/headers';
import { COOKIES } from '@/server/auth';

export const POST = route(async (request) => {
  limit(request, 'register', 20, 60);
  if (!getSettings().registrationOpen) throw new ApiError(403, 'New accounts are closed at the moment.');
  const { username, password } = await body(request);
  const name = checkUsername(username);
  if (!name) throw new ApiError(400, 'Use 3 to 16 letters, numbers, spaces, - or _ for your name.');
  if (!validPassword(password)) throw new ApiError(400, 'Use a password with at least 8 characters.');
  const current = await currentPlayer();
  const id = await register(name, password, current?.guest ? current : null);
  if (!id) throw new ApiError(409, 'That name is already taken.');
  if (current?.guest) hub().playerChanged(id, { username: name });
  else await openSession(request, 'player', id);
  return { profile: profileOf(playerFromToken((await cookies()).get(COOKIES.player)?.value)!) };
});
