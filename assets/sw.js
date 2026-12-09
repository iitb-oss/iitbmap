// the build's precacheList prepends self.__BUILD__ (app files, version); unbuilt (dev), it saves pages only
const BUILD = self.__BUILD__ ?? { version: "v2", files: [] };
const SHELL_CACHE = "iitb-campus-map-shell-" + BUILD.version;
// tiles and glyphs keep across app updates; their URLs are versioned
const TILE_CACHE = "iitb-campus-map-tiles-v1";

/** From the cache, else the network, saving what arrives. */
const cacheFirst = (cacheName, key, request) =>
  caches.open(cacheName).then((cache) =>
    cache.match(key).then(
      (cached) =>
        cached ??
        fetch(request).then((response) => {
          if (response.ok) cache.put(key, response.clone());
          return response;
        }),
    ),
  );

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // the page fetched these before the worker existed; one at a time, a failure is refetched on use
  const scope = self.registration.scope;
  const urls = [scope, scope + "reach/", scope + "qr/", ...BUILD.files.map((f) => scope + f)];
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      for (const url of urls) {
        // a hashed file the last deploy already saved is copied over, not downloaded again
        const old = url.includes("/assets/") && (await caches.match(url));
        await (old ? cache.put(url, old) : cache.add(url)).catch(() => {});
      }
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== TILE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.pathname.endsWith(".pbf")) {
    event.respondWith(cacheFirst(TILE_CACHE, request.url, request));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Cache key drops the query string: every shareable-route URL (?from=&to=&...) serves the
  // same app-shell document, so keying on it verbatim would grow the cache without bound.
  const cacheKey = new URL(request.url);
  cacheKey.search = "";

  // hashed build files never change under their name, so cache first
  if (url.pathname.includes("/assets/")) {
    event.respondWith(cacheFirst(SHELL_CACHE, cacheKey.href, request));
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(cacheKey.href, copy));
        }
        return response;
      })
      .catch(() =>
        caches
          .match(cacheKey.href)
          // an unvisited /b/<slug>/ page offline: the app shell reads the slug itself
          .then((cached) => cached ?? (request.mode === "navigate" ? caches.match(self.registration.scope) : undefined))
          .then((cached) => cached ?? Response.error()),
      ),
  );
});
