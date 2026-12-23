/* global self, caches */
// Only cache the public, tenant-free waiting screen. All other requests stay network-only.
const cacheName = 'fasrun-maintenance-v1';
const page = '/maintenance.html';
const script = '/maintenance.js';
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        [page, script].map((url) => new Request(url, { credentials: 'omit', redirect: 'error', cache: 'no-store' })),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isScript = url.pathname === script && request.destination === 'script';
  if (
    !isScript &&
    (request.mode !== 'navigate' ||
      /^\/(api|static|healthz|readyz)(\/|$)/.test(url.pathname) ||
      (url.pathname.startsWith('/auth/') && !['/auth/login', '/auth/callback'].includes(url.pathname)))
  )
    return;
  event.respondWith(
    (async () => {
      const response = await fetch(request).catch(() => undefined);
      if (response && ![502, 503, 504].includes(response.status)) return response;
      const fallback = await caches.match(isScript ? script : page, { cacheName });
      return fallback ?? response ?? Response.error();
    })(),
  );
});
