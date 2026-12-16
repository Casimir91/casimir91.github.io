/* Liceo STEAM · Timer: mini timer and installable app (PWA). Same code as toolbox/clock-app.js.
   Mini timer: where the browser has Document Picture-in-Picture (Chrome, Edge, recent Firefox on a computer)
   it is a small window that stays above every other program; elsewhere the page itself shrinks to the same
   view. The compact view also switches on by itself when the window is made very small (split screen,
   Samsung pop-up view). */
(() => {
  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const mini = $("mini"), time = $("mini-time"), go = $("mini-start"), back = $("mini-back");
  const openBtn = $("miniBtn"), panel = $("panel-timer");
  let pip = null, opening = false;
  let manual = false;       // compact view asked with the button (no floating window available)
  let dismissed = false;    // the user left the automatic compact view

  /* ---------- the view mirrors the timer (references, not ids: the element moves to the other window) ---------- */
  TbTimer.subscribe(s => {
    time.textContent = s.text;
    mini.classList.toggle("long", s.text.length > 5);
    mini.classList.toggle("done", s.done);
    go.textContent = s.running || s.done ? "Stop" : "Start";
    if (pip) pip.document.title = s.text + " · Timer";
  });
  go.addEventListener("click", () => TbTimer.toggle());

  /* ---------- compact page ---------- */
  const small = matchMedia("(max-height: 340px), (max-width: 280px)");
  const typing = () => /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName);  // phone keyboards shrink the page
  function layout() {
    if (pip) return;
    if (!small.matches) dismissed = false;
    const auto = small.matches && !dismissed && !panel.hidden && !typing();
    const on = manual || auto;
    mini.hidden = !on;
    document.body.classList.toggle("mini-on", on);
  }
  if (small.addEventListener) small.addEventListener("change", layout); else small.addListener(layout);
  new MutationObserver(layout).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("focusout", () => setTimeout(layout, 300));
  back.addEventListener("click", () => { manual = false; dismissed = small.matches; layout(); openBtn.focus(); });

  /* ---------- floating window ---------- */
  function copyStyles(doc) {
    for (const sheet of document.styleSheets) {
      try {
        const st = doc.createElement("style");
        st.textContent = [...sheet.cssRules].map(r => r.cssText).join("\n");
        doc.head.appendChild(st);
      } catch (e) {
        if (!sheet.href) continue;
        const l = doc.createElement("link"); l.rel = "stylesheet"; l.href = sheet.href; doc.head.appendChild(l);
      }
    }
  }
  const copyTheme = () => {
    if (!pip) return;
    for (const k of ["theme", "palette", "mode"]) if (root.dataset[k]) pip.document.documentElement.dataset[k] = root.dataset[k];
  };
  new MutationObserver(copyTheme).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-mode", "data-palette"] });
  const paintBtn = () => {
    openBtn.textContent = pip ? "⧉ Close mini timer" : "⧉ Mini timer";
    openBtn.setAttribute("aria-pressed", String(!!pip));
  };

  async function floatOut() {
    const w = await window.documentPictureInPicture.requestWindow({ width: 300, height: 170 });
    pip = w;
    w.document.documentElement.lang = "en";
    copyStyles(w.document); copyTheme();
    mini.classList.add("pip"); mini.hidden = false;
    w.document.body.appendChild(mini);
    w.document.title = time.textContent + " · Timer";
    document.body.classList.remove("mini-on"); manual = false;
    try { w.navigator.wakeLock.request("screen").catch(() => {}); } catch (e) {}   // keep the screen on while it floats
    w.addEventListener("pagehide", () => {       // closed by the user: bring the view home
      pip = null; mini.classList.remove("pip"); mini.hidden = true;
      document.body.insertBefore(mini, $("toast"));
      paintBtn(); layout();
    });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    paintBtn();
  }
  openBtn.addEventListener("click", async () => {
    TbTimer.unlockAudio();                        // so the alarm can sound even if Start is pressed in the mini window
    if (pip) { pip.close(); return; }
    if (opening) return;
    opening = true;
    try {
      if (!("documentPictureInPicture" in window)) throw new Error("unsupported");
      await floatOut();
    } catch (e) {
      manual = true;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      layout(); go.focus();
    } finally { opening = false; }
  });
  addEventListener("pagehide", () => { if (pip) pip.close(); });
  layout();

  /* ---------- app (PWA): installable and offline ---------- */
  const btn = $("pwaBtn"), toast = $("toast");
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (standalone && /[?&]source=pwa/.test(location.search)) root.classList.add("app");
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol))
    addEventListener("load", () => navigator.serviceWorker.register("steam-sw.js", { scope: "./" }).catch(() => {}));
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let ask = null, hide = null;
  // it sits with the other round buttons at the top (toolbox.js fills that bar when the page is ready)
  addEventListener("DOMContentLoaded", () => setTimeout(() => $("themebar").appendChild(btn)));
  if (!standalone && ios) btn.hidden = false;     // iOS has no install prompt: the button explains the steps
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; if (!standalone) btn.hidden = false; });
  addEventListener("appinstalled", () => { ask = null; btn.hidden = true; });
  btn.addEventListener("click", async () => {
    if (ask) { ask.prompt(); await ask.userChoice; ask = null; btn.hidden = true; return; }
    toast.textContent = "Share → Add to Home Screen"; toast.hidden = false;
    clearTimeout(hide); hide = setTimeout(() => { toast.hidden = true; }, 5000);
  });
})();
