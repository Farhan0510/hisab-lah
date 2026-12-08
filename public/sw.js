// Hisab Lah service worker.
//
// FINANCE APP RULE: never cache HTML pages, RSC payloads, API routes or any
// Supabase request. Only these are cached:
//   - hashed /_next/static/ assets  (cache-first, capped)
//   - /icons/* and the manifest     (stale-while-revalidate)
//   - the /offline page             (network-only navigations fall back to it)
// Everything else is left to the browser (the worker does not respond).

const BUILD_ID =
  new URL(self.location.href).searchParams.get("v") || "dev";

const CACHE_PREFIX = "hisab-lah-";
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_ID}`;

const OFFLINE_URL = "/offline";
const MANIFEST_URL = "/manifest.webmanifest";

const PRECACHE = [
  OFFLINE_URL,
  MANIFEST_URL,
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
  "/icons/apple-touch-icon.png",
];

const MAX_STATIC_ENTRIES = 60;

// ---------------------------------------------------------
// INSTALL (no skipWaiting: the page asks via SKIP_WAITING)
// ---------------------------------------------------------

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(
          PRECACHE.map(
            (url) => new Request(url, { cache: "reload" })
          )
        )
      )
  );
});

// ---------------------------------------------------------
// ACTIVATE: drop caches from other builds
// ---------------------------------------------------------

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME
          )
          .map((key) => caches.delete(key))
      )
    )
  );
});

// ---------------------------------------------------------
// MESSAGES
// ---------------------------------------------------------

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// ---------------------------------------------------------
// HELPERS
// ---------------------------------------------------------

function isCacheable(response) {
  return (
    response &&
    response.status === 200 &&
    response.type === "basic"
  );
}

// Keep the newest MAX_STATIC_ENTRIES /_next/static/ entries.
// cache.keys() returns entries in insertion order, oldest first.
async function pruneStaticCache(cache) {
  const keys = (await cache.keys()).filter((request) =>
    new URL(request.url).pathname.startsWith("/_next/static/")
  );

  const excess = keys.length - MAX_STATIC_ENTRIES;

  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

async function cacheFirstStatic(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  if (cached) {
    return cached;
  }

  const response = await fetch(request);

  if (isCacheable(response)) {
    await cache.put(request, response.clone());
    await pruneStaticCache(cache);
  }

  return response;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request);

  const refresh = fetch(event.request)
    .then(async (response) => {
      if (isCacheable(response)) {
        await cache.put(event.request, response.clone());
      }
      return response;
    })
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }

  return (await refresh) || Response.error();
}

// ---------------------------------------------------------
// FETCH
// ---------------------------------------------------------

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  // Supabase (auth, REST, storage, signed URLs) and every other
  // third party: never touch.
  if (url.origin !== self.location.origin) {
    return;
  }

  // Page navigations: network only. Offline page on failure.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return cached || Response.error();
      })
    );
    return;
  }

  // RSC / Next data requests and API routes: never cached.
  if (
    request.headers.get("RSC") ||
    url.searchParams.has("_rsc") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/data/")
  ) {
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirstStatic(request));
    return;
  }

  if (
    url.pathname.startsWith("/icons/") ||
    url.pathname === MANIFEST_URL
  ) {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }

  // Anything else: not handled.
});
