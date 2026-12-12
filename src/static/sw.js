/**
 * Service Worker léger pour le fonctionnement 100 % hors-ligne au gymnase
 * (compatible racine locale et sous-chemin GitHub Pages).
 */
const CACHE_NAME = "basket-u11-rotations-v2";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./css/styles.css",
  "./js/storage.js",
  "./js/config_codec.js",
  "./js/solver.js",
  "./js/timer.js",
  "./js/export.js",
  "./js/app.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isTailwindCdn = url.hostname === "cdn.tailwindcss.com";

  if (!isSameOrigin && !isTailwindCdn) return;

  // Stratégie stale-while-revalidate : réponse rapide hors-ligne + mise à jour en arrière-plan
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === "opaque")) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    )
  );
});
