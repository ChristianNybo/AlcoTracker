// Network first, so updates arrive at once; the cache is only for being offline.
// Other apps share this origin on GitHub Pages: only touch caches with our prefix.
const PREFIX = "alcotracker-";
const CACHE = `${PREFIX}v1`;
const FILES = ["./", "style.css", "app.js", "model.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const signal = AbortSignal.timeout(4000); // poor reception: fall back quickly
      const res = await fetch(e.request.url, { cache: "no-cache", signal });
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === "navigate" ? await cache.match("./") : null) ?? Response.error();
    }
  })());
});
