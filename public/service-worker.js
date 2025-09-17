// service-worker.js
// Version (bump this when you change caches)
const SW_VERSION = 'v1';

// Cache names
const PRECACHE = `precache-${SW_VERSION}`;
const RUNTIME = `runtime-${SW_VERSION}`;
const IMAGES_CACHE = `images-${SW_VERSION}`;
const API_CACHE = `api-${SW_VERSION}`;

// Files to precache (app shell). Add your CSS/JS/HTML static resources here.
const PRECACHE_URLS = [
  '/',                  // index.html
  '/index.html',        // some hosts require explicit index.html
  '/JBP.css',           // adjust names to match your files
  '/JBP2.js',           // main JS
  //favicon.ico',       // optional
  // add other static assets you want available instantly
];

// Limit functions
async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxItems) {
    await cache.delete(keys[0]);
    // recursive trim
    await trimCache(cacheName, maxItems);
  }
}

// Install: pre-cache app shell
self.addEventListener('install', event => {
  console.log('[SW] install');
  event.waitUntil(
    caches.open(PRECACHE)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()) // activate worker immediately
  );
});

// Activate: clean up old caches
self.addEventListener('activate', event => {
  console.log('[SW] activate');
  const currentCaches = [PRECACHE, RUNTIME, IMAGES_CACHE, API_CACHE];
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.filter(k => !currentCaches.includes(k))
            .map(k => caches.delete(k))
      );
    }).then(() => self.clients.claim()) // take control of pages
  );
});

// Helper: respond with network fallback to cache
async function fetchAndCache(request, cacheName) {
  try {
    const networkResponse = await fetch(request);
    // only cache successful responses
    if (networkResponse && networkResponse.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    // network failed, try cache
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    return cached || Promise.reject('no-match');
  }
}

// Fetch handler - routing logic
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);

  // 1) Handle navigation requests (html pages) — App shell: network-first then fallback to cache
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => {
        // fresh from network, also update cache
        const copy = res.clone();
        caches.open(RUNTIME).then(cache => cache.put(req, copy));
        return res;
      }).catch(() => caches.match('/index.html'))
    );
    return;
  }

  // 2) API: /api/products   -> stale-while-revalidate
  if (url.pathname.startsWith('/api/products')) {
    event.respondWith((async () => {
      const cache = await caches.open(API_CACHE);
      const cached = await cache.match(req);
      // Serve cached first, then update cache in background
      const networkPromise = fetch(req).then(networkResponse => {
        if (networkResponse && networkResponse.status === 200) {
          cache.put(req, networkResponse.clone());
        }
        return networkResponse;
      }).catch(() => null);

      return cached || (await networkPromise) || new Response(JSON.stringify([]), {
        headers: { 'Content-Type': 'application/json' }
      });
    })());
    return;
  }

  // 3) Images: cache-first with size limit
  if (req.destination === 'image' || url.pathname.match(/\.(png|jpg|jpeg|gif|webp|svg)$/)) {
    event.respondWith((async () => {
      const cache = await caches.open(IMAGES_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const response = await fetch(req);
        if (response && response.status === 200) {
          cache.put(req, response.clone());
          // trim to max 60 images
          trimCache(IMAGES_CACHE, 60);
        }
        return response;
      } catch (err) {
        return caches.match('/fallback-image.png'); // optional placeholder
      }
    })());
    return;
  }

  // 4) Static file caching: CSS/JS => cache-first (precached) then network fallback
  if (req.destination === 'script' || req.destination === 'style' || url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetchAndCache(req, RUNTIME))
    );
    return;
  }

  // Default: network first then cache
  event.respondWith(fetch(req).catch(() => caches.match(req)));
});