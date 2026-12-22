import { signIn } from '@/server/auth';
import { ApiError, body, closeSession, limit, openSession, route } from '@/server/http';
import { profileOf } from '@/server/results';

export const POST = route(async (request) => {
  limit(request, 'login', 15, 10);
  const { username, password } = await body(request);
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200) throw new ApiError(400, 'Enter your name and password.');
  const player = await signIn(username, password);
  if (!player) throw new ApiError(401, 'That name and password do not match.');
  if (player.banned) throw new ApiError(403, 'This account is banned.');
  await closeSession('player');
  await openSession(request, 'player', player.id);
  return { profile: profileOf(player) };
});
