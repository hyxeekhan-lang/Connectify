const CACHE_NAME = "connectify-shell-v1";
const APP_SHELL = ["/offline.html", "/icons/connectify.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("connectify-shell-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  ) {
    return;
  }

  event.respondWith(
    fetch(request).catch(async () => {
      if (request.mode === "navigate") {
        const offlinePage = await caches.match("/offline.html");
        if (offlinePage) return offlinePage;
      }
      const cachedResponse = await caches.match(request);
      if (cachedResponse) return cachedResponse;
      return Response.error();
    }),
  );
});
