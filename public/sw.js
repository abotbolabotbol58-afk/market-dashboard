/* Market Dashboard service worker: app-shell caching, offline copies of data, push notifications. */
const CACHE = 'md-shell-v3';
const API_CACHE = 'md-api-v1'; // cleared on logout (lib/client.ts)
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];
// Live / private-per-call endpoints that must never be served from cache.
const NO_CACHE_API = ['/api/stream', '/api/voice', '/api/auth', '/api/jobs', '/api/cron', '/api/health', '/api/push'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== API_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (NO_CACHE_API.some((p) => url.pathname.startsWith(p))) return;
    // Data is always fetched fresh; the last good copy is kept only for when the network is down
    // (e.g. a tunnel or flight mode), so the app shows the last known data instead of an error.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.open(API_CACHE).then((c) => c.match(req)).then((hit) => hit || Response.error())),
    );
    return;
  }
  // Hashed (immutable) in production; in local dev the names are reused, so never cache them there.
  if (url.pathname.startsWith('/_next/static/') && self.location.hostname !== 'localhost') {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }
  if (req.mode === 'navigate') {
    // Network first for pages, offline fallback to the cached shell.
    event.respondWith(fetch(req).catch(() => caches.match(req).then((hit) => hit || caches.match('/'))));
  }
});

self.addEventListener('push', (event) => {
  let data = { title: 'Market Dashboard', body: '', url: '/alerts', tag: undefined };
  try {
    data = Object.assign(data, event.data ? event.data.json() : {});
  } catch (e) {
    data.body = event.data ? event.data.text() : '';
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag,
      dir: 'rtl',
      lang: 'he',
      data: { url: data.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate(target);
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
