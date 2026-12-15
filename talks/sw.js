'use strict';

// Cache the listing, shared styles, the site icon, and slide previews.
const root = self.registration.scope;
const index = new URL('index.html', root).href;
const assets = [index, new URL('../style.css', root).href,
  new URL('../favicon.svg', root).href,
  new URL('koornwinder/slides/12-1280.webp', root).href,
  new URL('double-forest/preview.svg', root).href,
  new URL('chromatic-quasisymmetric/preview.svg', root).href];
const directory = 'talks-directory-v1';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(directory);
    await cache.addAll(assets.map(url => new Request(url, {cache:'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // The original deck used /talks/ as its scope. Reuse the identical files
    // under their new URLs without making returning visitors download them again.
    const previous = 'koornwinder-talk-v1';
    const old = await caches.has(previous) && await caches.open(previous);
    const legacy = old && await old.match(index, {ignoreVary:true});
    if (legacy) {
      for (const request of await old.keys()) {
        if (!request.url.startsWith(root)) continue;
        const path = request.url.slice(root.length);
        if (path.startsWith('koornwinder/')) continue;
        const dest = new URL('koornwinder/' + path, root).href;
        const saved = await old.match(request);
        if (saved) await old.put(dest, saved);
        await old.delete(request);
      }
    }
    await self.clients.claim();
    if (legacy) {
      // The old worker may already have answered this first visit with the deck.
      for (const tab of await self.clients.matchAll({type:'window'})) {
        const url = new URL(tab.url);
        if (url.origin + url.pathname === root || url.origin + url.pathname === index) {
          tab.navigate(tab.url).catch(() => {});
        }
      }
    }
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const path = url.origin + url.pathname;
  const key = path === root ? index : path;
  if (!assets.includes(key)) return;
  // Fetch the latest list online so new talks appear without a worker update.
  event.respondWith((async () => {
    const cache = await caches.open(directory);
    try {
      const response = await fetch(event.request, {cache:'no-cache'});
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(key, {ignoreVary:true});
      if (saved) return saved;
      throw error;
    }
  })());
});
