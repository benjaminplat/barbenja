// Service worker: app offline beschikbaar. Ophogen van VERSIE (ook in js/versie.js) = nieuwe release;
// de app toont dan een balk "Nieuwe versie" en wisselt pas na een tik.
const VERSIE = '1.4.0';
const CACHE = `barbenja-${VERSIE}`;
const BESTANDEN = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/db.js',
  './js/store.js',
  './js/sync.js',
  './js/schema.js',
  './js/progressie.js',
  './js/ui.js',
  './js/grafiek.js',
  './js/versie.js',
  './js/views/vandaag.js',
  './js/views/schema.js',
  './js/views/voortgang.js',
  './js/views/instellingen.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' omzeilt de HTTP-cache van GitHub Pages (max-age 600), anders kan een oude versie mee.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BESTANDEN.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith('barbenja-') && k !== CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const index = await cache.match('./index.html');
      if (index) return index;
    }
    return fetch(req);
  })());
});
