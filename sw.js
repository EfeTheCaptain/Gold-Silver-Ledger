/* sw.js — service worker for the Gold-Silver Ledger app.
 *
 * Install: precache the app shell. Activate: delete caches that are not the
 * current one. Fetch: pass through non-GET and cross-origin requests. Market data
 * data must never be cached. Navigations and all other same-origin GET
 * requests are network-first; navigations fall back to the cached /index.html
 * and other same-origin GETs fall back to the cached copy, else 503.
 * Never cache identity/endpoint probes (any URL whose pathname starts with /__).
 */

const CACHE_NAME = 'silver-ledger-v7';

// EXACT precache list (one entry per file that exists).
const PRECACHE = [
  '/',
  '/index.html',
  '/css/app.css',
  '/js/main.js',
  '/js/state/app-state.js',
  '/js/ui/rate.js',
  '/js/ui/range-view.js',
  '/js/ui/dashboard.js',
  '/js/ui/ledger.js',
  '/js/ui/format.js',
  '/js/ui/i18n.js',
  '/js/ui/data-view.js',
  '/js/ui/band-scale.js',
  '/js/ui/lot-register.js',
  '/js/ui/settings.js',
  '/js/ui/market.js',
  '/js/engine/index.js',
  '/js/engine/lofo.js',
  '/js/engine/figures.js',
  '/js/engine/buckets.js',
  '/js/engine/validate.js',
  '/js/import/index.js',
  '/js/import/xlsx-reader.js',
  '/js/import/folder-sheet.js',
  '/js/import/preview.js',
  '/js/export/exporter.js',
  '/store/logic.js',
  '/store/db.js',
  '/vendor/xlsx.full.min.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        await cache.addAll(PRECACHE);
      } catch {
        // Some shell entries may not exist yet (other lanes in flight). Cache
        // what exists so the shell still precaches.
        await Promise.all(
          PRECACHE.map(async (url) => {
            try {
              await cache.add(url);
            } catch {
              /* skip missing entry */
            }
          }),
        );
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only same-origin GET requests are handled; everything else passes through.
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Never cache identity/endpoint probes.
  if (url.pathname.startsWith('/__')) return;

  const isNavigation = req.mode === 'navigate';

  if (isNavigation) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(req);
          if (response && response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put('/index.html', response.clone());
          }
          return response;
        } catch {
          const cached = await caches.match('/index.html', { ignoreSearch: true });
          if (cached) return cached;
          return new Response('Offline', {
            status: 503,
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          });
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const response = await fetch(req);
        if (response && response.ok) {
          if (response.type === 'basic') {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(req, response.clone());
          }
          return response;
        }
      } catch {
        // fetch failed: fall through to the cache below.
      }
      const cached = await caches.match(req, { ignoreSearch: true });
      if (cached) return cached;
      return new Response('Offline', {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    })(),
  );
});
