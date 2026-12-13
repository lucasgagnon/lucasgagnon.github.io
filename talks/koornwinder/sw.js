'use strict';
importScripts('slides.js');

// Bump the release when publishing new slide artwork or presentation code.
const prefix = 'koornwinder-talk-';
const release = prefix + 'v2';
const scope = self.registration.scope;
const sizes = [1280, 1920, 2560, 3840, 'preview'];
const page = new URL('index.html', scope).href;
const shell = ['index.html', 'present.css', 'slides.js', 'animations.js', 'present.js']
  .map(name => new URL(name, scope).href);
function images(width) {
  return slideInfo.map((_, i) => new URL(slideSource(i+1, width), scope).href);
}
const files = new Set([...shell, ...sizes.flatMap(images)]);

// First visits can start saving as soon as the opening slide appears. For
// upgrades, keep the working release until the replacement is fully saved
// and the presenter has closed any tabs using the previous version.
self.addEventListener('install', event => {
  if (self.registration.active) event.waitUntil(saveDeck(1920));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== release) await caches.delete(name);
    }
  })());
});

// Intercept only this presentation's files. Both entry URLs work on an offline reload.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = url.hash = '';
  const key = url.href === scope ? page : url.href;
  if (!files.has(key)) return;
  event.respondWith(caches.match(key, {cacheName:release, ignoreVary:true})
    .catch(() => undefined).then(saved => saved || fetch(event.request)));
});

const listeners = new Set();
let saving;
function report(state, percent) {
  for (const client of listeners) client.postMessage({type:'talk-offline', state, percent});
}

async function download(cache, url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      cache:'reload', priority:'low', redirect:'error', signal:controller.signal
    });
    const type = response.headers.get('Content-Type') || '';
    const expected = url.endsWith('.webp') ? 'image/webp' : url.endsWith('.js') ? 'javascript'
      : url.endsWith('.css') ? 'text/css' : 'text/html';
    if (response.status !== 200 || !type.includes(expected)) throw Error('Unexpected response for ' + url);
    await cache.put(url, response);
  } finally {
    clearTimeout(timer);
  }
}

async function missing(cache) {
  const saved = new Set((await cache.keys()).map(request => request.url));
  return new Set([...files].filter(url => !saved.has(url)));
}

async function saveDeck(width) {
  const cache = await caches.open(release);
  const needed = await missing(cache);
  if (needed.size) {
    // Prioritize the display in use, then previews and alternate projector sizes.
    const order = [...new Set([width, 'preview', ...sizes])].filter(w => sizes.includes(w));
    const queue = [...shell, ...order.flatMap(images)].filter(url => needed.has(url));
    let failed = false;
    async function saveNext() {
      while (!failed && queue.length) {
        const url = queue.shift();
        try {
          await download(cache, url);
          needed.delete(url);
          if (needed.size) report('saving', Math.floor(100 * (1 - needed.size / files.size)));
        } catch {
          failed = true;
        }
      }
    }
    await Promise.all(Array.from({length:4}, saveNext));
    if (failed || (await missing(cache)).size) throw Error('Incomplete offline copy');
  }
}

self.addEventListener('message', event => {
  if (event.data?.type !== 'save-talk' || !event.source) return;
  listeners.add(event.source);
  if (!saving) {
    saving = saveDeck(event.data.width).then(() => report('ready'), () => report('error')).finally(() => {
      saving = undefined;
      listeners.clear();
    });
  }
  event.waitUntil(saving);
});
