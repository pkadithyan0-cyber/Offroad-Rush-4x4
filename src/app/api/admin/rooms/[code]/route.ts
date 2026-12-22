import { ApiError, logAdmin, requireAdmin, route } from '@/server/http';
import { hub } from '@/server/hub';

export const DELETE = route<{ params: Promise<{ code: string }> }>(async (_, { params }) => {
  const admin = await requireAdmin(), { code } = await params;
  if (!hub().closeRoom(code)) throw new ApiError(404, 'That room is already closed.');
  logAdmin(admin.username, `Closed room ${code}`);
});
