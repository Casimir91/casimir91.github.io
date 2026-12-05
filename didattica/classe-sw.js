// App di classe (Prima, Seconda, Terza, Quarta, TOLC): un solo service worker, registrato una volta per cartella.
// Offline resta disponibile SOLO ciò che lo studente ha già aperto.
// Strategia "network first": online arrivano sempre i file nuovi (e vengono salvati); offline, o se la rete
// impiega più di 4 s, si usa la copia. Nessun numero di versione da cambiare dopo un publish.
const SCOPE = new URL(self.registration.scope).pathname;   // es. /didattica/terza/
const CACHE = 'classe:' + SCOPE;
const CDN = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com'];  // formule e librerie delle pagine
const wanted = (u) => u.origin === self.location.origin || CDN.includes(u.hostname);
// "/x/" e "/x/index.html" sono la stessa pagina; ?source=pwa non crea una seconda copia
const KEY = (u) => u.origin + u.pathname.replace(/\/index\.html$/, '/');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OFFLINE = '<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<title>Offline</title><body style="font-family:system-ui,sans-serif;padding:2rem;line-height:1.5">'
  + '<h1>Sei offline</h1><p>Questa pagina non l’hai ancora aperta su questo dispositivo, quindi non è salvata.</p>'
  + '<p><a href="./" onclick="history.back();return false">← Torna indietro</a></p>';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// al primo accesso la pagina è già caricata quando il worker parte: ci passa l'elenco di quello che ha usato
self.addEventListener('message', (e) => {
  if (!e.data || !Array.isArray(e.data.opened)) return;
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(e.data.opened.map(async (href) => {
    try {
      const u = new URL(href);
      if (!wanted(u) || await c.match(KEY(u))) return;
      const res = await fetch(href);
      if (res.status === 200) await c.put(KEY(u), res);
    } catch (err) {}
  }))));
});

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || r.headers.has('range') || !wanted(u)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = KEY(u);
    const net = fetch(r).then((res) => { if (res.status === 200) c.put(key, res.clone()).catch(() => {}); return res; });
    e.waitUntil(net.catch(() => {}));
    try { return await Promise.race([net, sleep(4000).then(() => { throw new Error('slow'); })]); }
    catch (err) {
      const copy = await c.match(key);
      if (copy) return copy;
      try { return await net; }
      catch (offline) {
        if (r.mode === 'navigate') return new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        throw offline;
      }
    }
  })());
});
