import { ApiError, body, logAdmin, requireAdmin, route } from '@/server/http';
import { getSettings, saveSettings } from '@/server/settings';

export const GET = route(async () => {
  await requireAdmin();
  return { settings: getSettings() };
});

export const PUT = route(async (request) => {
  const admin = await requireAdmin(), change = await body(request);
  const error = saveSettings(change);
  if (error) throw new ApiError(400, error);
  logAdmin(admin.username, `Changed settings: ${Object.keys(change).join(', ')}`);
  return { settings: getSettings() };
});
