import { cookies } from 'next/headers';
import { COOKIES } from '@/server/auth';
import { requirePlayer, route } from '@/server/http';
import { createTicket } from '@/server/tickets';

/** A pass for the live connection, for players whose page comes from another address than the game server. */
export const POST = route(async () => {
  await requirePlayer();
  return { ticket: createTicket((await cookies()).get(COOKIES.player)!.value) };
});
