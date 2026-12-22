import { requireAdmin, route } from '@/server/http';
import { raceHistory } from '@/server/results';

const PAGE = 15;

export const GET = route(async (request) => {
  await requireAdmin();
  const page = Math.max(0, Math.trunc(Number(new URL(request.url).searchParams.get('page')) || 0));
  return { ...raceHistory({ limit: PAGE, offset: page * PAGE }), pageSize: PAGE };
});
