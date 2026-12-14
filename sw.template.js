// Offline support. Caches only this app's own files; client data lives in
// IndexedDB on the phone and never passes through here.
// The cache version and the file list below are filled in at build time.


const CACHE = "ct-phone-__VERSION__";
const SHELL = ["./", ...__ASSETS__];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))));
  // First install: take over right away. Later versions wait for the user's "Update".
  if (!self.registration.active) void self.skipWaiting();
});

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("ct-phone-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    // The page always comes from this version's cache, so it matches its files exactly.
    e.respondWith(caches.open(CACHE).then((c) => c.match("./", { ignoreVary: true })).then((hit) => hit ?? fetch(req)));
    return;
  }
  // ignoreVary: servers add "Vary" headers, and the page's own requests carry different
  // headers than the precache did, which made Chrome miss the cache when offline.
  e.respondWith(caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true, ignoreVary: true })).then((hit) => hit ?? fetch(req)));
});
