import type { MetadataRoute } from 'next';

/** Lets Android add the game to the home screen and open it without the browser bar. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'OFFROAD RUSH 4x4', short_name: 'Offroad Rush', start_url: '/', display: 'fullscreen',
    background_color: '#20261c', theme_color: '#20261c', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
