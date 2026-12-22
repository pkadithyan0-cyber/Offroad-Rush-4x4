// Where the game server is. Empty when this site is served by the game server itself, which is the normal case.
// On Vercel, which cannot run the game server, it is the address of the server that does.
export const GAME_SERVER = (process.env.NEXT_PUBLIC_GAME_SERVER_URL ?? '').trim().replace(/\/+$/, '');
