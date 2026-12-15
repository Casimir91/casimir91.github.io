/* Ardesia · app: installable (PWA), works offline, full screen button.
   - The installed app opens as a window without the browser bar; at the first touch it goes full screen
     (a browser only allows full screen after a tap). The ⛶ button goes in and out; if you leave full screen,
     it does not come back until the app is opened again.
   - "← Toolbox" is hidden in the app (there is no browser bar to come back from). */
(() => {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} } };
  const toast = (m) => { const t = $("toast"); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 5200); };
  const standalone = matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || navigator.standalone === true;
  if (standalone) root.classList.add("app");

  /* ---------- service worker + install ---------- */
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol))
    addEventListener("load", () => navigator.serviceWorker.register("board-sw.js", { scope: "board.html" }).catch(() => {}));
  const pwa = $("pwaBtn");
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let ask = null;
  if (pwa) {
    if (!standalone && ios) pwa.hidden = false;                 // iOS has no install prompt: the button explains the steps
    addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; if (!standalone) pwa.hidden = false; });
    addEventListener("appinstalled", () => { ask = null; pwa.hidden = true; });
    pwa.addEventListener("click", async () => {
      if (ask) { ask.prompt(); try { await ask.userChoice; } catch (e) {} ask = null; pwa.hidden = true; return; }
      toast("Share → Add to Home Screen");
    });
  }

  /* ---------- full screen ---------- */
  const de = root, fs = $("fsBtn");
  const enter = de.requestFullscreen || de.webkitRequestFullscreen;
  const leave = document.exitFullscreen || document.webkitExitFullscreen;
  const allowed = document.fullscreenEnabled || document.webkitFullscreenEnabled;
  if (!enter || !allowed) { if (fs) fs.hidden = true; return; }       // e.g. iPhone: no full screen API
  const cur = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const go = () => { try { const p = enter.call(de); if (p && p.catch) p.catch(() => {}); } catch (e) {} };
  const out = () => { try { const p = leave.call(document); if (p && p.catch) p.catch(() => {}); } catch (e) {} };
  function sync() {
    if (!fs) return;
    const on = !!cur(), t = on ? "Exit full screen (Esc)" : "Full screen";
    fs.classList.toggle("on", on); fs.setAttribute("aria-pressed", String(on)); fs.title = t; fs.setAttribute("aria-label", t);
  }
  if (fs) {
    fs.hidden = false;
    fs.addEventListener("click", () => { if (cur()) { ss.set("ardesia-fs", "off"); out(); } else { ss.set("ardesia-fs", "on"); go(); } fs.blur(); });
  }
  const changed = () => { sync(); if (!cur() && ss.get("ardesia-fs") !== "off") ss.set("ardesia-fs", "off"); };   // left with Esc or a system gesture: do not force it back
  document.addEventListener("fullscreenchange", changed);
  document.addEventListener("webkitfullscreenchange", changed);
  sync();

  // installed app: first touch (browsers need one) goes full screen, unless it was left on purpose in this session
  if (standalone && !cur() && ss.get("ardesia-fs") !== "off") {
    const arm = () => {
      if (ss.get("ardesia-fs") === "off" || cur()) return;
      ss.set("ardesia-fs", "on"); go();
    };
    addEventListener("pointerup", arm, { once: true, capture: true });
  }
})();
