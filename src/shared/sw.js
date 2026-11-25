// Service worker template for the whole app. NOT served as-is: the `service-worker` plugin in
// vite.config.js fills in CACHE and PRECACHE at build time and writes the
// result to dist/sw.js. Dev mode registers no worker.
//
// Strategy:
//   - install: precache every file of the build, so the app works offline
//     from the first launch after install;
//   - navigations: network first (a new deploy shows up on the next launch),
//     falling back to the cached page when offline;
//   - everything else: cache first — asset names are content-hashed, so a
//     cached copy is never stale.
// The scope is the whole app folder: home, openings and Threat Scan.

const CACHE = '__CACHE__';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('chess-trainer-') && k !== CACHE).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    const key = url.origin + url.pathname; // ?pos=… must not multiply cache entries
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(key, copy));
          }
          return res;
        })
        .catch(() => caches.match(key).then((r) => r || caches.match(req, { ignoreSearch: true }))),
    );
    return;
  }

  event.respondWith(caches.match(req).then((r) => r || fetch(req)));
});
