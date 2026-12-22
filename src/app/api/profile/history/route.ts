import { requirePlayer, route } from '@/server/http';
import { raceHistory } from '@/server/results';

export const GET = route(async () => raceHistory({ playerId: (await requirePlayer()).id, limit: 20, offset: 0 }));
