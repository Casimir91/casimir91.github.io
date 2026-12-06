/* Class Kit as an installable app (PWA): offline and "Install" button. */
(() => {
  const root = document.documentElement, $ = (id) => document.getElementById(id);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (standalone && /[?&]source=pwa/.test(location.search)) root.classList.add("app");
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol))
    addEventListener("load", () => navigator.serviceWorker.register("classkit-sw.js", { scope: "classkit" }).catch(() => {}));
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const btn = $("pwaBtn");
  let ask = null;
  if (!standalone && ios) btn.hidden = false;     // iOS has no install prompt: the button explains the steps
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; if (!standalone) btn.hidden = false; });
  addEventListener("appinstalled", () => { ask = null; btn.hidden = true; });
  btn.addEventListener("click", async () => {
    if (ask) { ask.prompt(); await ask.userChoice; ask = null; btn.hidden = true; return; }
    const t = $("toast");
    t.textContent = "Share → Add to Home Screen. The installed app starts empty: export a backup first."; t.hidden = false;
    setTimeout(() => { t.hidden = true; }, 7000);
  });
  // it sits with the other round buttons at the top (toolbox.js fills that bar when the page is ready)
  addEventListener("DOMContentLoaded", () => setTimeout(() => $("themebar").appendChild(btn)));
})();
