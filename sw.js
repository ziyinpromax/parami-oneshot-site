/* One Shot Browser site — Service Worker.
   Caches the site shell (index, CSS, logo) so the site opens with no
   internet once visited over HTTP(S) — e.g. on GitHub Pages.
   NOTE: Service Workers do NOT run from file:// URLs. Opening the site
   as a local file offline is covered by the single-file export
   (OneShotBrowser-offline.html), not by this worker. */
var CACHE = 'oneshot-browser-site-v2';
var FILES = [
  './',
  './index.html',
  './browser.html',
  './style.css',
  './browser.css',
  './site.js',
  './auth.js',
  './browser.js',
  './manifest.webmanifest',
  './assets/logo.jpg',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(FILES); })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) return cached;
      return fetch(event.request).then(function (resp) {
        var copy = resp.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        return resp;
      }).catch(function () {
        return caches.match('./index.html');
      });
    })
  );
});
