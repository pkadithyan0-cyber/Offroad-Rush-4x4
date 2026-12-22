import { networkInterfaces } from 'node:os';
import { route } from '@/server/http';
import { getSettings } from '@/server/settings';

/** The settings that players' browsers need to know. */
export const GET = route((request) => {
  const { maintenance, registrationOpen, guestsAllowed, maxPlayersPerRoom, defaultLaps } = getSettings();
  // Only for a player on the computer that runs the game: the address that friends on the same Wi-Fi can open.
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(request.headers.get('host') ?? '');
  const wifiAddress = local ? Object.values(networkInterfaces()).flat().find((n) => n?.family === 'IPv4' && !n.internal)?.address ?? null : null;
  return { maintenance, registrationOpen, guestsAllowed, maxPlayersPerRoom, defaultLaps, wifiAddress };
});
