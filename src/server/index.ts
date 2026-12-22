// Starts everything on one port: the Next.js site, its API and the multiplayer server.
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import next from 'next';

if (existsSync('.env')) process.loadEnvFile('.env');

const { ensureAdmin } = await import('./auth');
const { startRealtime } = await import('./realtime');

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT) || 3000;

await ensureAdmin();
const server = createServer();
const app = next({ dev, port, httpServer: server });
await app.prepare();
const handle = app.getRequestHandler();

server.on('request', (req, res) => {
  if (req.url?.startsWith('/socket.io')) return; // answered by Socket.IO
  // The real address, for rate limits. Behind a reverse proxy, set TRUST_PROXY=1.
  const forwarded = process.env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : '';
  // Requests that come through the Vercel site carry the player's own address.
  const key = process.env.PROXY_KEY, viaSite = !!key && req.headers['x-proxy-key'] === key ? String(req.headers['x-player-ip'] ?? '') : '';
  req.headers['x-client-ip'] = viaSite || forwarded || req.socket.remoteAddress || 'unknown';
  void handle(req, res);
});
const realtime = startRealtime(server);

server.listen(port, () => {
  const phone = Object.values(networkInterfaces()).flat().find((n) => n?.family === 'IPv4' && !n.internal)?.address;
  console.log(`\nOFFROAD RUSH 4x4\n  This computer:  http://localhost:${port}${phone ? `\n  Phone (Wi-Fi):  http://${phone}:${port}` : ''}\n  Admin:          http://localhost:${port}/admin\n`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { realtime.stop(); process.exit(0); });
}
