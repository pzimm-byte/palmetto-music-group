import type { MetadataRoute } from 'next';

/** Lets members add the app to their home screen. Colours here are the SPEC page and brand tokens. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PBC Songwriters',
    short_name: 'Songwriters',
    description: 'Private songwriting group for Palmetto Baptist Church.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F4F4F4',
    theme_color: '#F4F4F4',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
