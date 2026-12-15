'use strict';
importScripts('slides.js');

// Bump the release when publishing new slide artwork or presentation code.
const prefix = 'koornwinder-talk-';
const release = prefix + 'v4';
const scope = self.registration.scope;
const sizes = [1280, 1920, 2560, 3840, 'preview'];
const page = new URL('index.html', scope).href;
const shell = [
  'index.html', 'present.css', 'slides.js', 'animations.js', 'present.js', '../../favicon.svg'
].map(name => new URL(name, scope).href);
function images(width) {
  return slideInfo.map((_, i) => new URL(slideSource(i+1, width), scope).href);
}
const files = new Set([...shell, ...sizes.flatMap(images)]);

// Take over without waiting for other tabs to close. Leave any talk in
// progress alone. Only the page can start a download, respecting its opt-out.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function previousCopies() {
  return (await caches.keys()).filter(name => name.startsWith(prefix) && name !== release);
}

function valid(response, url) {
  const type = response.headers.get('Content-Type') || '';
  const expected = url.endsWith('.webp') ? 'image/webp'
    : url.endsWith('.js') ? 'javascript'
    : url.endsWith('.css') ? 'text/css'
    : url.endsWith('.svg') ? 'image/svg+xml' : 'text/html';
  return response.status === 200 && type.includes(expected);
}

async function serve(request, key) {
  const isCode = shell.includes(key);
  let cache, saved;
  try {
    // Never create a new download just because the user opened the talk.
    if (await caches.has(release)) {
      cache = await caches.open(release);
      saved = await cache.match(key, {ignoreVary:true});
      if (saved && !isCode) return saved;
    }
    if (!saved) {
      for (const cacheName of await previousCopies()) {
        saved = await caches.match(key, {cacheName, ignoreVary:true});
        if (saved) break;
      }
    }
  } catch { /* Browsers with storage disabled can still fetch the slides. */ }

  // Refresh the player and animations on opening. Use the saved copy on
  // slow or unavailable networks and keep slide changes local during the talk.
  if (saved && self.navigator.onLine === false) return saved;
  const controller = new AbortController();
  const timer = saved && setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(request, {cache:'no-store', signal:controller.signal});
    if (!valid(response, key)) return saved || response;
    if (isCode && cache && saved) {
      await cache.put(key, response.clone()).catch(() => {});
      if (controller.signal.aborted) return saved;
    }
    return response;
  } catch (error) {
    if (saved) return saved;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// Intercept only this presentation's files. Both entry URLs work on an offline reload.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = url.hash = '';
  const key = url.href === scope ? page : url.href;
  if (!files.has(key)) return;
  event.respondWith(serve(event.request, key).then(response => {
    if (!shell.includes(key) || !response.ok) return response;
    // Keep the browser's memory cache from bypassing this check on reload.
    const headers = new Headers(response.headers);
    headers.delete('Content-Length');
    headers.delete('Content-Encoding');
    headers.set('Cache-Control', 'no-store');
    return new Response(response.body, {headers});
  }));
});

const listeners = new Set();
let saving, task;
function report(state, percent) {
  for (const client of listeners) client.postMessage({type:'talk-offline', state, percent});
}

async function download(cache, url, signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel);
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      cache:'reload', priority:'low', redirect:'error', signal:controller.signal
    });
    if (!valid(response, url)) throw Error('Unexpected response for ' + url);
    await cache.put(url, response);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

async function missing(cache) {
  const saved = new Set((await cache.keys()).map(request => request.url));
  return new Set([...files].filter(url => !saved.has(url)));
}

async function saveDeck(width, signal) {
  const cache = await caches.open(release);
  const needed = await missing(cache);
  if (needed.size) {
    // Prioritize the display in use, then previews and alternate projector sizes.
    const order = [...new Set([width, 'preview', ...sizes])].filter(w => sizes.includes(w));
    const queue = [...shell, ...order.flatMap(images)].filter(url => needed.has(url));
    let failed = false;
    async function saveNext() {
      while (!failed && !signal.aborted && queue.length) {
        const url = queue.shift();
        try {
          await download(cache, url, signal);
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
  // An interrupted upgrade must leave the last working offline copy intact.
  if (!signal.aborted) {
    for (const name of await previousCopies()) await caches.delete(name);
  }
}

self.addEventListener('message', event => {
  if (event.data?.type === 'cancel-save') {
    task?.abort();
    event.waitUntil(Promise.resolve(saving).then(() => event.ports[0]?.postMessage('stopped')));
    return;
  }
  if (event.data?.type !== 'save-talk' || !event.source) return;
  // Legacy tabs used to request a new download on every controller change.
  if (!event.data.enabled) {
    // A cached page from before the download controls has no opt-out check.
    // Acknowledge a complete copy without starting another download for it.
    event.waitUntil((async () => {
      const names = (await caches.keys()).filter(name => name.startsWith(prefix));
      for (const name of names) {
        if (!(await missing(await caches.open(name))).size) {
          event.source.postMessage({type:'talk-offline', state:'ready'});
          return;
        }
      }
      event.source.postMessage({type:'talk-offline', state:'error'});
    })());
    return;
  }
  listeners.add(event.source);
  if (!saving) {
    task = new AbortController();
    saving = saveDeck(event.data.width, task.signal).then(
      () => { if (!task.signal.aborted) report('ready'); },
      () => { if (!task.signal.aborted) report('error'); }
    ).finally(() => {
      saving = undefined;
      task = undefined;
      listeners.clear();
    });
  }
  event.waitUntil(saving);
});
