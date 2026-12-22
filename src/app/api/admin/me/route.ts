import { requireAdmin, route } from '@/server/http';

export const GET = route(async () => ({ username: (await requireAdmin()).username }));
