// Class Kit · service worker: the app works offline.
// Its scope is the prefix "classkit": it covers classkit.html and the tutorial classkit-tour.html, nothing else.
// Strategy "network first": online you always get the newest files (they are also stored); offline, or if the
// network is slower than 4 s, the stored copy is used. No version number to bump after a publish.
// Class lists are not here: they live in localStorage. Reading a Google Sheet needs the network.
const CACHE = 'classkit-app';
const FILES = [
  'classkit.html', 'classkit.css', 'classkit.js', 'classkit-import.js', 'classkit-backup.js', 'classkit-app.js', 'classkit-tour.html',
  'toolbox.css', 'toolbox.js', 'refresh.js', 'classkit.webmanifest',
  '../img/classkit.svg', '../img/classkit-32.png', '../img/classkit-192.png', '../img/classkit-512.png', '../img/classkit-maskable-512.png', '../img/classkit-apple-180.png',
].map((f) => new URL(f, self.location).href);
const KEY = (u) => u.origin + u.pathname;   // a query such as ?source=pwa must not create a second entry
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((u) => fetch(u, { cache: 'reload' }).then((r) => r.ok && c.put(u, r)).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('classkit-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin || !FILES.includes(KEY(u))) return; // everything else goes straight to the network
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = KEY(u);
    const net = fetch(key + u.search, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(key, res.clone()); return res; });
    try { return await Promise.race([net, sleep(4000).then(() => { throw new Error('slow'); })]); }
    catch (err) { return (await c.match(key)) || net; }
  })());
});
