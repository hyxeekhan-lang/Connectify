const CACHE_NAME = "connectify-static-v2";
const APP_SHELL = ["/offline.html", "/icons/connectify.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) =>
          (key.startsWith("connectify-static-") || key.startsWith("connectify-shell-")) &&
          key !== CACHE_NAME
        )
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

  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest";
  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      }),
    );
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

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = {};
  }
  const data = payload && typeof payload === "object" ? payload : {};
  const requestedUrl = typeof data.url === "string" ? data.url : "/";
  let safeUrl = "/";
  try {
    const targetUrl = new URL(requestedUrl, self.location.origin);
    if (targetUrl.origin === self.location.origin) {
      safeUrl = `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`;
    }
  } catch {
    safeUrl = "/";
  }
  event.waitUntil(
    self.registration.showNotification(
      typeof data.title === "string" ? data.title.slice(0, 100) : "Connectify",
      {
        body: typeof data.body === "string" ? data.body.slice(0, 180) : "You have a new message.",
        icon: "/icons/connectify.svg",
        badge: "/icons/connectify.svg",
        tag: typeof data.tag === "string" ? data.tag.slice(0, 100) : "connectify-notification",
        data: { url: safeUrl },
        renotify: false,
      },
    ),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requestedUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  let safeUrl = self.location.origin;
  try {
    const targetUrl = new URL(requestedUrl, self.location.origin);
    if (targetUrl.origin === self.location.origin) safeUrl = targetUrl.href;
  } catch {
    safeUrl = self.location.origin;
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.navigate(safeUrl);
        return client.focus();
      }
      return self.clients.openWindow(safeUrl);
    }),
  );
});
