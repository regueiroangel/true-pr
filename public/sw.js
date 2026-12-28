/*
  Lets True PR open without a connection: gyms are often basements. Your workouts are already in this browser.
  Pages: network first, so a new version shows at once. Built files have a hash in their name: cache first.
  Never touches sign-in (/api) or Hevy.
*/
const CACHE = 'true-pr-1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/icon.svg'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const copy = r.clone();
            e.waitUntil(caches.open(CACHE).then((c) => c.put('/', copy)));
          }
          return r;
        })
        .catch(() => caches.match('/', { ignoreVary: true })),
    );
    return;
  }
  if (!url.pathname.startsWith('/assets/')) return;
  // The name already says which file it is: a different Vary or Origin header must not hide it.
  e.respondWith(
    caches.match(e.request, { ignoreVary: true }).then(
      (hit) =>
        hit ??
        fetch(e.request).then((r) => {
          // A missing file is answered with the page itself: never keep that as a script.
          if (r.ok && !/html/.test(r.headers.get('content-type') ?? '')) {
            const copy = r.clone();
            e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
          }
          return r;
        }),
    ),
  );
});
