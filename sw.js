const CACHE_NAME = "khitba-portal-cache-v105";

self.addEventListener("install", event => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("khitba-portal-cache-") && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.includes("/khitba-portal/")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const isPage = req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
      if (isPage) {
        // Always request the current portal document first; never flash an old cached interface.
        try {
          const fresh = await fetch(req, { cache: "no-store" });
          if (fresh && fresh.ok && fresh.type === "basic") await cache.put(req, fresh.clone());
          return fresh;
        } catch {
          const saved = await cache.match(req);
          if (saved) return saved;
          const home = await cache.match(new URL("./index.html", self.registration.scope).href);
          return home || Response.error();
        }
      }
      const saved = await cache.match(req);
      const update = fetch(req, { cache: "no-store" }).then(async response => {
        if (response && response.ok && response.type === "basic") await cache.put(req, response.clone());
        return response;
      });
      if (saved) {
        event.waitUntil(update.then(() => {}).catch(() => {}));
        return saved;
      }
      try { return await update; } catch { return Response.error(); }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(req, { cache: "no-store" });
      if (response && response.ok && response.type === "basic") {
        await cache.put(req, response.clone());
      }
      return response;
    } catch (error) {
      const saved = await cache.match(req);
      if (saved) return saved;
      if (req.mode === "navigate") {
        return (await cache.match(new URL("./index.html", self.registration.scope).href))
          || (await cache.match(self.registration.scope))
          || Response.error();
      }
      return Response.error();
    }
  })());
});
