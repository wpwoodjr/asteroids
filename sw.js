// Service worker: lets the game install as a PWA and run offline.
// Bump CACHE_VERSION whenever the precached files change.
const CACHE_VERSION = 'asteroids-v5';
// How long a page load waits for the network before using the cached copy (a poor
// connection; the download carries on, for next time)
const NETWORK_TIMEOUT = 3000;
// Every fetch checks with the server ('no-cache': it sends the ETag and an unchanged
// file costs only a "not modified" answer). Plain fetches go through the browser's HTTP
// cache, and GitHub Pages lets that reuse files for 10 minutes, which held back a new
// version that long.
const CHECK = { cache: 'no-cache' };

const APP_SHELL = [
  './',
  './index.html',
  './asteroids.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    // Straight from the server ('reload'), not the browser's HTTP cache: installed
    // within 10 minutes of a visit, it could otherwise save the previous version, which
    // GitHub Pages lets the browser keep, and the first offline launch would open it
    await cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // The game loads nothing from other sites; leave any such request to the browser
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  // Pages: network first so updates show up right away; the cached copy when offline,
  // or when the network takes longer than NETWORK_TIMEOUT (it's saved when it comes)
  if (request.mode === 'navigate') {
    // (Saved without the query string: one copy of each page, always the latest. Saved
    // with it, ?a and ?b were separate copies, and the lookup could find an older one.)
    const key = request.url.split('?')[0];
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      const network = fetch(request, CHECK).then((response) => {
        if (response.ok) event.waitUntil(cache.put(key, response.clone()));
        return response;
      });
      event.waitUntil(network.catch(() => {})); // (let it finish after the cached copy is used)
      const cached = (await cache.match(key)) || (await cache.match('./asteroids.html'));
      if (!cached) return network;
      const late = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT));
      return Promise.race([network.catch(() => cached), late]);
    })());
    return;
  }

  // Everything else: serve from cache, refresh in the background
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request);
    const refresh = fetch(request, CHECK).then(async (response) => {
      if (response.ok) await cache.put(request, response.clone());
      return response;
    }).catch(() => cached || Response.error());
    event.waitUntil(refresh);
    return cached || refresh;
  })());
});
