import { closeSession, currentPlayer, route } from '@/server/http';
import { hub } from '@/server/hub';

export const POST = route(async () => {
  const player = await currentPlayer();
  await closeSession('player');
  if (player) hub().removePlayer(player.id, 'You signed out.');
});
