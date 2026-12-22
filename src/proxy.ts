// On Vercel: passes accounts, results, leaderboards and admin requests on to the game server.
// On the game server itself, and while developing, it does nothing.
import { NextResponse, type NextRequest } from 'next/server';
import { GAME_SERVER } from '@/shared/online';

export function proxy(request: NextRequest) {
  if (GAME_SERVER) {
    const headers = new Headers(request.headers);
    // Tells the game server who the player is, for its limits. It believes this only with the right key.
    headers.set('x-player-ip', request.headers.get('x-real-ip') ?? 'unknown');
    headers.set('x-proxy-key', process.env.PROXY_KEY ?? '');
    return NextResponse.rewrite(new URL(request.nextUrl.pathname + request.nextUrl.search, GAME_SERVER), { request: { headers } });
  }
  if (process.env.VERCEL) return NextResponse.json({ error: 'The online game server is not connected yet. You can still drive alone.' }, { status: 503 });
  return NextResponse.next();
}
export const config = { matcher: '/api/:path*' };
