import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Market Dashboard',
    short_name: 'Market',
    description: 'דשבורד שוק ההון בזמן אמת',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    // Any orientation: phones sideways for charts, tablets and car screens in landscape.
    orientation: 'any',
    dir: 'rtl',
    lang: 'he',
    categories: ['finance', 'business', 'news'],
    background_color: '#0a0d12',
    theme_color: '#0a0d12',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Long-press the app icon (Android / Windows / Mac) for quick actions.
    shortcuts: [
      { name: 'רשימות מעקב', short_name: 'רשימות', url: '/watchlists', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
      { name: 'התראות', url: '/alerts', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
