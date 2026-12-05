import type { MetadataRoute } from 'next';

/**
 * Web app manifest, so staff can install the counter dashboard as an app
 * (Chrome/Edge: the install icon in the address bar; Android: "Add to Home
 * screen"; iOS Safari: Share → Add to Home Screen). It opens on /dashboard,
 * which sends anyone not logged in to /login. Customers never need it: their
 * booking links work in any browser.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Washboard counter',
    short_name: 'Washboard',
    description: 'Car wash queue: booking links, the live queue and shop status',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#f5f7fa',
    theme_color: '#0b5cc2',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
