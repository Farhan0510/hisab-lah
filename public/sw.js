const CACHE_NAME = "hisab-lah-v2";

const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
  "/icons/apple-touch-icon.png",
];

// =========================================
// INSTALL
// =========================================

self.addEventListener(
  "install",
  (event) => {
    event.waitUntil(
      caches
        .open(CACHE_NAME)
        .then((cache) =>
          cache.addAll(
            STATIC_ASSETS
          )
        )
    );

    self.skipWaiting();
  }
);

// =========================================
// ACTIVATE
// =========================================

self.addEventListener(
  "activate",
  (event) => {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter(
                (key) =>
                  key !==
                  CACHE_NAME
              )
              .map(
                (key) =>
                  caches.delete(
                    key
                  )
              )
          )
        )
    );

    self.clients.claim();
  }
);

// =========================================
// FETCH
// =========================================

self.addEventListener(
  "fetch",
  (event) => {
    const request =
      event.request;

    if (
      request.method !== "GET"
    ) {
      return;
    }

    const url =
      new URL(
        request.url
      );

    if (
      url.origin !==
      self.location.origin
    ) {
      return;
    }

    // =====================================
    // NEVER CACHE PAGE NAVIGATION
    // =====================================

    if (
      request.mode ===
      "navigate"
    ) {
      event.respondWith(
        fetch(request)
      );

      return;
    }

    // =====================================
    // NEVER CACHE DYNAMIC ROUTES
    // =====================================

    const dynamicRoutes = [
      "/dashboard",
      "/house/",
      "/join/",
      "/login",
      "/signup",
      "/api/",
    ];

    const isDynamicRoute =
      dynamicRoutes.some(
        (route) =>
          url.pathname ===
            route ||
          url.pathname.startsWith(
            route
          )
      );

    if (
      isDynamicRoute ||
      url.pathname.includes(
        "/export/"
      )
    ) {
      return;
    }

    // =====================================
    // STATIC ASSETS ONLY
    // =====================================

    const isStaticAsset =
      url.pathname.startsWith(
        "/_next/static/"
      ) ||
      url.pathname.startsWith(
        "/icons/"
      ) ||
      url.pathname ===
        "/manifest.webmanifest";

    if (!isStaticAsset) {
      return;
    }

    event.respondWith(
      caches
        .match(request)
        .then(
          async (
            cached
          ) => {
            if (cached) {
              return cached;
            }

            const response =
              await fetch(
                request
              );

            if (
              !response ||
              response.status !==
                200
            ) {
              return response;
            }

            const copy =
              response.clone();

            const cache =
              await caches.open(
                CACHE_NAME
              );

            await cache.put(
              request,
              copy
            );

            return response;
          }
        )
    );
  }
);