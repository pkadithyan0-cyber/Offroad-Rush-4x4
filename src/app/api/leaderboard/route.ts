import { route } from '@/server/http';
import { leaderboard } from '@/server/results';
import { isTrackId, TRACKS } from '@/shared/tracks';

export const GET = route((request) => {
  const query = new URL(request.url).searchParams, track = query.get('track');
  return { rows: leaderboard(query.get('by') === 'wins' ? 'wins' : 'lap', isTrackId(track) ? track : TRACKS[0].id) };
});
