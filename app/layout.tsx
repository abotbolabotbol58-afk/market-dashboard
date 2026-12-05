import type { Metadata, Viewport } from 'next';
import { SplashGate } from '@/components/SplashGate';
import './globals.css';

export const metadata: Metadata = {
  title: 'Market Dashboard',
  description: 'דשבורד שוק ההון בזמן אמת',
  applicationName: 'Market Dashboard',
  appleWebApp: { capable: true, title: 'Market', statusBarStyle: 'black-translucent' },
  icons: {
    icon: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  formatDetection: { telephone: false },
  other: { 'mobile-web-app-capable': 'yes' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0a0d12' },
    { media: '(prefers-color-scheme: light)', color: '#f6f7f9' },
  ],
};

// iPhone + iPad launch images shown by iOS the instant the home-screen app opens
// (portrait CSS points x pixel ratio; each has a portrait and a landscape image in public/splash).
const STARTUP: [number, number, number][] = [
  [440, 956, 3], [430, 932, 3], [402, 874, 3], [393, 852, 3], [428, 926, 3],
  [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2],
  [744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2],
  [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2],
];

// Applies the saved theme before first paint to avoid a flash; ?splash=1 forces the loading screen (for previewing).
const themeScript = `(function(){try{var t=localStorage.getItem('md-theme')||'dark';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){document.documentElement.classList.add('dark');}if(/[?&]splash=1/.test(location.search))document.documentElement.classList.add('force-splash');})();`;

function SplashLogo() {
  return (
    <svg viewBox="0 0 100 100" className="md-splash-logo" aria-hidden="true">
      <defs>
        <linearGradient id="mdsl" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#10b981" />
          <stop offset="1" stopColor="#4ade80" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="96" height="96" rx="24" fill="#0b1410" stroke="rgba(52,211,153,0.35)" strokeWidth="1.5" />
      <polyline points="18,68 38,48 52,58 80,30" fill="none" stroke="url(#mdsl)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="80" cy="30" r="6.5" fill="#6091ff" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {STARTUP.flatMap(([w, h, r]) =>
          (['portrait', 'landscape'] as const).map((o) => (
            <link
              key={`${w}-${h}-${r}-${o}`}
              rel="apple-touch-startup-image"
              media={`screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: ${o})`}
              href={o === 'portrait' ? `/splash/splash-${w * r}x${h * r}.jpg` : `/splash/splash-${h * r}x${w * r}.jpg`}
            />
          )),
        )}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="font-sans antialiased">
        {/* Loading screen: part of the server HTML so it paints before any JavaScript runs. */}
        <div id="md-splash" role="status" aria-label="טוען">
          <SplashLogo />
          <div className="md-splash-title">Market Dashboard</div>
          <div className="md-splash-bar">
            <div className="md-splash-fill" />
          </div>
        </div>
        {children}
        <SplashGate />
      </body>
    </html>
  );
}
