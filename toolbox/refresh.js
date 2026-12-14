/* Toolbox · "Update" button, shared by every tool (and by the class apps, which load it on demand).

   What the button does when pressed:
   1. asks the server for the page again, skipping every cache (no network: it says so and stays put);
   2. downloads fresh copies of the page's own scripts, stylesheets and manifest ("cache: reload"), so the
      browser's HTTP cache (GitHub Pages sends max-age=600) cannot hand back a file published a few minutes ago;
   3. asks the service worker, if the tool has one, to look for a new version of itself;
   4. reloads the page and, once reloaded, confirms with a short message.
   The tools' own data (localStorage, IndexedDB) is never touched.

   A tool that must not be interrupted (a running timer, music playing) defines
   window.TbRefreshGuard = () => "reason" | null  and the button waits until it returns null.

   Where the button goes: in #themebar if the page has one; else before the light/dark button #th (Arkana,
   Colori, LCH); else a small round button in the bottom-left corner. Add  data-manual  to the <script> tag
   (or set it on a script you inject) to get no button at all, only window.TbRefresh.run().
   The language of the labels follows <html lang>: "it" gives Italian, anything else English. */
(() => {
  if (window.TbRefresh) return;
  const manual = !!(document.currentScript && document.currentScript.hasAttribute("data-manual"));
  const it = /^it/i.test(document.documentElement.lang || "");
  const T = it
    ? { label: "↻ Aggiorna", icon: "↻", title: "Cerca una versione più recente di questa pagina e ricarica", run: "Aggiorno…",
        off: "Sei offline: resta la versione salvata.", fail: "Il sito non risponde: resta la versione salvata.", done: "Aggiornato ✓" }
    : { label: "↻ Update", icon: "↻", title: "Look for a newer version of this page and reload it", run: "Updating…",
        off: "You are offline: the saved version stays.", fail: "The site does not answer: the saved version stays.", done: "Updated ✓" };

  const SKIP = /\/vendor\/|\.(png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp3|wav|ogg|m4a|mp4|webm|pdf|tgz|zip)$/i;
  const FLAG = "tb-refreshed";
  let toastEl = null, toastTimer = 0, busy = false;

  /* ---------- message ---------- */
  function toast(text) {
    if (!document.body) return;
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "tb-toast"; toastEl.setAttribute("role", "status"); toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text; toastEl.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("on"), 3200);
  }

  /* ---------- what to download again ---------- */
  function urls() {
    const set = new Set();
    const add = (u) => {
      try { const x = new URL(u, location.href); x.hash = ""; if (x.origin === location.origin && !SKIP.test(x.pathname)) set.add(x.href); } catch (e) {}
    };
    add(location.href);
    document.querySelectorAll("script[src], link[rel~='stylesheet'][href], link[rel='manifest'][href]").forEach((e) => add(e.src || e.href));
    try { performance.getEntriesByType("resource").forEach((r) => add(r.name)); } catch (e) {}
    return [...set].slice(0, 60);
  }
  const get = (u, ms) => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    return fetch(u, { cache: "reload", credentials: "same-origin", signal: c.signal })
      .then((r) => r.arrayBuffer().then(() => r)).finally(() => clearTimeout(t));
  };

  /* ---------- the service worker looks for a new version of itself, and we wait (a little) for it to take over ---------- */
  async function updateWorkers() {
    if (!("serviceWorker" in navigator)) return;
    let regs = [];
    try { regs = (await navigator.serviceWorker.getRegistrations()).filter((r) => location.href.startsWith(r.scope)); } catch (e) {}
    await Promise.all(regs.map(async (reg) => {
      try { await reg.update(); } catch (e) { return; }
      const w = reg.installing || reg.waiting;
      if (!w || w.state === "activated") return;
      await new Promise((ok) => {
        const done = () => { if (w.state === "activated" || w.state === "redundant") ok(); };
        w.addEventListener("statechange", done); setTimeout(ok, 4000); done();
      });
    }));
  }

  /* ---------- the whole operation ---------- */
  async function run(btn) {
    if (busy) return;
    const why = typeof window.TbRefreshGuard === "function" ? window.TbRefreshGuard() : null;
    if (why) { toast(why); return; }
    if (navigator.onLine === false) { toast(T.off); return; }
    busy = true;
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); if (btn.dataset.full) btn.textContent = "↻ …"; }
    toast(T.run);
    try {
      const main = await get(location.href.split("#")[0], 8000);       // is the site there at all?
      if (!main.ok) throw new Error("http " + main.status);
      await Promise.all(urls().map((u) => get(u, 15000).catch(() => {})));
      await updateWorkers();
      try { sessionStorage.setItem(FLAG, String(Date.now())); } catch (e) {}
      location.reload();
    } catch (e) {
      busy = false;
      if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); btn.textContent = label; }
      toast(navigator.onLine === false ? T.off : T.fail);
    }
  }

  /* ---------- the button ---------- */
  const css = document.createElement("style");
  css.textContent =
    ".tb-toast{position:fixed;left:50%;bottom:calc(1rem + env(safe-area-inset-bottom,0px));transform:translate(-50%,.6rem);z-index:2147483000;" +
    "max-width:min(90vw,26rem);padding:.55rem .95rem;border-radius:.75rem .2rem;background:var(--fg,#111);color:var(--bg,#fff);" +
    "font:500 .95rem/1.3 var(--font,system-ui,sans-serif);box-shadow:0 4px 18px rgba(0,0,0,.35);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s}" +
    ".tb-toast.on{opacity:1;transform:translate(-50%,0)}" +
    ".themebar .tb-refresh{padding:.35rem .8rem;min-height:2.25rem;font-size:.9rem}" +
    ".tb-refresh[disabled]{opacity:.6;cursor:progress}" +
    ".tb-refresh-tg{font-size:18px;line-height:1}" +
    ".tb-refresh-fab{position:fixed;left:.6rem;bottom:calc(.6rem + env(safe-area-inset-bottom,0px));z-index:50;width:2.5rem;height:2.5rem;min-width:0;min-height:0;" +
    "padding:0;border-radius:50%;font-size:1.2rem;line-height:1;opacity:.75;background:var(--surface,var(--card,#fff));color:var(--fg,#111);border:1px solid var(--border,#888);cursor:pointer}" +
    ".tb-refresh-fab:hover,.tb-refresh-fab:focus-visible{opacity:1}" +
    "@media print{.tb-refresh,.tb-toast{display:none!important}}";
  document.head.appendChild(css);

  function mount() {
    if (document.querySelector(".tb-refresh")) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "tb-refresh"; b.title = T.title; b.setAttribute("aria-label", T.title);
    const bar = document.getElementById("themebar"), th = document.getElementById("th");
    if (bar) { b.textContent = T.label; b.dataset.full = "1"; bar.appendChild(b); }
    else if (th && th.parentNode) {
      b.className += " tg tb-refresh-tg"; b.textContent = T.icon;
      if (th.parentNode.tagName === "HEADER") {          // Arkana: the header spreads its children, so the two buttons go in one box
        const box = document.createElement("span");
        box.style.cssText = "display:inline-flex;align-items:center;gap:.4rem";
        th.parentNode.insertBefore(box, th); box.append(b, th);
      } else th.parentNode.insertBefore(b, th);
    }
    else { b.className += " tb-refresh-fab"; b.textContent = T.icon; document.body.appendChild(b); }
    b.addEventListener("click", () => run(b));
  }

  window.TbRefresh = { run, toast, button: null };

  /* after the reload: say that it worked */
  function confirmed() {
    let t = 0;
    try { t = +sessionStorage.getItem(FLAG) || 0; sessionStorage.removeItem(FLAG); } catch (e) {}
    if (t && Date.now() - t < 30000) toast(T.done);
  }
  const ready = () => { if (!manual) mount(); window.TbRefresh.button = document.querySelector(".tb-refresh"); confirmed(); };
  // one tick after DOMContentLoaded: toolbox.js has filled #themebar by then, so the button comes last
  // (a deferred script runs before that event: wait for it; "load" is the safety net if it has already passed)
  let started = false;
  const go = () => { if (started) return; started = true; setTimeout(ready, 0); };
  if (document.readyState === "complete") go();
  else { document.addEventListener("DOMContentLoaded", go); addEventListener("load", go); }
})();
