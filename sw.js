const CACHE_NAME = 'order-board-v24';
const CORE_ASSETS = [
  './',
  './index.html',
  './pallet-list.html',
  './styles.css?v=24',
  './pallet-list.css?v=24',
  './app.js?v=24',
  './pallet-list.js?v=24',
  './data.js?v=24',
  './sync.js?v=24',
  './manifest.json?v=24',
  './icons/icon.svg?v=24',
  './icons/icon-192.png?v=24',
  './icons/icon-512.png?v=24',
  './icons/icon-maskable-512.png?v=24',
  './icons/apple-touch-icon.png?v=24',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Network-first for same-origin app assets so updates publish immediately,
// falling back cleanly to cache when offline.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((cached) => cached || caches.match('./index.html')))
  );
});
