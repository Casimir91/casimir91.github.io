// Jeopardy · service worker: the game works offline once it has been opened online.
// Scope is only jeopardy.html (Groovebox, Thumb, Clock, Class Kit and Ardesia have their own workers).
// Strategy "network first": online you always get the newest files (they are also stored); offline, or if the
// network is slower than 4 s, the stored copy is used. No version number to bump after a publish.
const CACHE = 'jeopardy-app';
const FILES = [
  'jeopardy.html', 'refresh.js', 'jeopardy.webmanifest',
  '../fonts/roboto-latin-400-normal.woff2', '../fonts/roboto-latin-500-normal.woff2', '../fonts/roboto-latin-700-normal.woff2',
  '../img/jeopardy.svg', '../img/jeopardy-32.png', '../img/jeopardy-apple-180.png',
  '../img/jeopardy-192.png', '../img/jeopardy-512.png', '../img/jeopardy-maskable-512.png',
].map((f) => new URL(f, self.location).href);
const KEY = (u) => u.origin + u.pathname;   // a query such as ?source=pwa must not create a second entry
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const known = new Set(FILES);

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(FILES.map((u) => fetch(u, { cache: 'reload' }).then((r) => { if (r.ok) return c.put(u, r); }).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('jeopardy-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin || !known.has(KEY(u))) return; // everything else goes straight to the network
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = KEY(u);
    const net = fetch(key + u.search, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(key, res.clone()); return res; });
    try { return await Promise.race([net, sleep(4000).then(() => { throw new Error('slow'); })]); }
    catch (err) { return (await c.match(key)) || net; }
  })());
});
