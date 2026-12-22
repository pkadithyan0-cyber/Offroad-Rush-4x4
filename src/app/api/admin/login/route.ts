import { signInAdmin } from '@/server/auth';
import { ApiError, body, limit, logAdmin, openSession, route } from '@/server/http';

export const POST = route(async (request) => {
  limit(request, 'admin-login', 8, 15);
  const { username, password } = await body(request);
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200) throw new ApiError(400, 'Enter your name and password.');
  const admin = await signInAdmin(username, password);
  if (!admin) throw new ApiError(401, 'That name and password do not match.');
  await openSession(request, 'admin', admin.id);
  logAdmin(admin.username, 'Signed in');
});
