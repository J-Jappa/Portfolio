/* Service worker for jasperjapp.com
 *
 * GitHub Pages sends every file with a 10-minute cache lifetime and no way
 * to change it, so after ten minutes a returning visitor's browser asks the
 * server about every file again. This worker keeps its own copies instead:
 *
 *   /_astro/ scripts and styles   cache first, forever. Their names change
 *                                 whenever their contents do.
 *   Images, thumbnails, fonts     served from the device straight away,
 *                                 refreshed in the background. Capped.
 *   Pages                         a copy fetched in the last five minutes
 *                                 (including ones prefetched before a click)
 *                                 is used as is. Older ones go to the
 *                                 network first, falling back to the copy
 *                                 if the network is slow or offline.
 *
 * Bump VERSION to throw every cached copy away on the next visit.
 */
const VERSION = "v1";
const ASSETS = `assets-${VERSION}`;
const MEDIA = `media-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const KEEP = [ASSETS, MEDIA, PAGES];

const MEDIA_MAX = 400; // images kept on the device
const PAGES_MAX = 60;
const PAGE_FRESH_MS = 5 * 60 * 1000;
const NETWORK_WAIT_MS = 2500;

const MEDIA_EXT = /\.(webp|avif|jpe?g|png|gif|svg|ico|woff2?|ttf)$/i;
const PAGE_PATH = /(\/|\.html)$|\/[^./]+$/;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter(n => !KEEP.includes(n)).map(n => caches.delete(n)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname === "/sw.js") return;

  const p = url.pathname;
  if (p.startsWith("/_astro/") && !MEDIA_EXT.test(p)) {
    event.respondWith(cacheFirst(req, ASSETS));
  } else if (MEDIA_EXT.test(p) && (p.startsWith("/opt/") || url.searchParams.has("v"))) {
    // Resized copies and versioned thumbnails: the name changes with the contents
    event.respondWith(cacheFirst(req, MEDIA, MEDIA_MAX));
  } else if (MEDIA_EXT.test(p)) {
    event.respondWith(staleWhileRevalidate(event, req, MEDIA, MEDIA_MAX));
  } else if (req.mode === "navigate" || PAGE_PATH.test(p)) {
    event.respondWith(page(event, req));
  }
  // Everything else (PDFs, video, feeds, analytics) goes straight through
});

async function cacheFirst(req, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") {
    await cache.put(req, res.clone());
    if (max) trim(cache, max);
  }
  return res;
}

// When a page is stored (often a prefetch, before any click), fetch the
// scripts and styles it needs too, so the click has nothing left to wait for
async function warm(html) {
  const cache = await caches.open(ASSETS);
  const urls = new Set();
  for (const m of html.matchAll(/(?:href|src)="(\/_astro\/[^"]+\.(?:css|js))"/g)) urls.add(m[1]);
  for (const u of urls) {
    if (await cache.match(u)) continue;
    try {
      const res = await fetch(u);
      if (res.ok) await cache.put(u, res);
    } catch {}
  }
}

async function staleWhileRevalidate(event, req, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  const update = fetch(req)
    .then(async res => {
      if (res.ok && res.type === "basic" && !res.redirected) {
        await cache.put(req, res.clone());
        trim(cache, max);
      }
      return res;
    })
    .catch(() => hit);
  if (hit) {
    event.waitUntil(update);
    return hit;
  }
  return update;
}

async function page(event, req) {
  // Let a navigation preload finish quietly even when a cached copy wins
  if (req.mode === "navigate" && event.preloadResponse) event.waitUntil(event.preloadResponse.catch(() => {}));
  const cache = await caches.open(PAGES);
  const key = new URL(req.url);
  key.search = "";
  key.hash = "";
  const hit = await cache.match(key.href);
  if (hit && Date.now() - Number(hit.headers.get("x-sw-stored") || 0) < PAGE_FRESH_MS) return hit;

  const net = (async () => {
    const res = (req.mode === "navigate" && (await event.preloadResponse)) || (await fetch(req));
    // Redirects (GitHub adds the trailing slash) are never stored: a
    // redirected response can't be replayed for a navigation
    if (res.ok && res.type === "basic" && !res.redirected && (res.headers.get("content-type") || "").includes("text/html")) {
      const body = await res.clone().arrayBuffer();
      const headers = new Headers(res.headers);
      headers.set("x-sw-stored", String(Date.now()));
      await cache.put(key.href, new Response(body, { status: res.status, statusText: res.statusText, headers }));
      trim(cache, PAGES_MAX);
      event.waitUntil(warm(new TextDecoder().decode(body)));
    }
    return res;
  })();
  event.waitUntil(net.catch(() => {}));

  if (!hit) return net;
  // Old copy on hand: give the network a moment, then fall back to it
  return Promise.race([
    net.catch(() => hit),
    new Promise(r => setTimeout(() => r(hit), NETWORK_WAIT_MS)),
  ]);
}

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}
