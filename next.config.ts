import { networkInterfaces } from 'node:os';
import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false, // no round Next.js button over the game while developing
  // Lets a phone on the same Wi-Fi open the development server.
  allowedDevOrigins: Object.values(networkInterfaces()).flat().filter((n) => n && !n.internal && n.family === 'IPv4').map((n) => n!.address),
  turbopack: { root: import.meta.dirname },
  async headers() {
    // Models and pictures are large and rarely change, so browsers may keep them for a day.
    const files = process.env.NODE_ENV === 'production' ? ['models', 'textures', 'images'].map((folder) => ({
      source: `/${folder}/:path*`, headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
    })) : [];
    return [...files, {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    }];
  },
};
export default config;
