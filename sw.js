// Service worker: keeps the game's own files on the device so it opens faster, without holding back updates.
//
// - Pages (index.html, admin.html): always from the network first, so a freshly opened game is the newest version.
//   Only when the network fails or takes longer than PAGE_TIMEOUT_MS does the saved copy open.
// - Files with ?v= in the address (scripts, styles, pictures): from the device once saved. A release changes the ?v=,
//   so a new version is a new address and is loaded from the network; the older copy of that file is dropped.
// - Other files of the game (fonts, pictures without ?v=): the saved copy at once, refreshed in the background.
// - Firebase, Google and every other site: not touched at all, so sign-in and game data always go to the network.
// - Any other file asked for without the cache goes straight to the network.
//
// Emergency: if this file ever misbehaves, publish a sw.js whose only code is
//   self.addEventListener("install", () => self.skipWaiting());
//   self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.map((n) => caches.delete(n)))).then(() => self.registration.unregister())));
// Browsers look for a new sw.js at least once a day and at every visit, so players drop it by themselves.
const CACHE = "cryp-v1";
const PAGE_TIMEOUT_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

const isPage = (url, request) => request.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
const pageKey = (url) => url.origin + url.pathname; // ?query and #hash do not make another page

async function save(request, response, key) {
  if (!response || !response.ok || response.type !== "basic") return;
  const cache = await caches.open(CACHE);
  const url = new URL(key || request.url);
  if (url.searchParams.has("v")) {
    // One version of each file is enough: drop the copies saved under another ?v=.
    for (const old of await cache.keys()) {
      const oldUrl = new URL(old.url);
      if (oldUrl.pathname === url.pathname && oldUrl.search !== url.search) await cache.delete(old);
    }
  }
  await cache.put(key || request, response);
}

async function page(event, url) {
  const key = pageKey(url);
  const network = fetch(event.request).then((response) => {
    event.waitUntil(save(event.request, response.clone(), key));
    return response;
  });
  network.catch(() => {}); // a late failure after the saved copy was shown is not an error
  const timeout = new Promise((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    const saved = await caches.match(key);
    return saved || await network;
  } catch (error) {
    const saved = await caches.match(key);
    if (saved) return saved;
    throw error;
  }
}

async function versioned(event) {
  const saved = await caches.match(event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  event.waitUntil(save(event.request, response.clone()));
  return response;
}

async function refreshed(event) {
  const saved = await caches.match(event.request);
  const network = fetch(event.request).then((response) => {
    event.waitUntil(save(event.request, response.clone()));
    return response;
  });
  if (saved) {
    event.waitUntil(network.catch(() => {}));
    return saved;
  }
  return network;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Firebase, Google, fonts from other sites: the network as usual
  if (url.pathname.endsWith("/sw.js")) return;
  if (isPage(url, request)) return event.respondWith(page(event, url)); // always the network first anyway
  if (["no-store", "no-cache", "reload"].includes(request.cache)) return; // asked for without the cache
  if (url.searchParams.has("v")) event.respondWith(versioned(event));
  else event.respondWith(refreshed(event));
});
