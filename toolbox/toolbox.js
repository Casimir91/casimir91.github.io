/* Toolbox shared script: theme (Acid or Electro dreams), day/night, optional motion,
   zoom buttons, screen wake lock. The same choice holds in every tool (localStorage).
   Until someone presses ☀/☾, day or night follows the device (prefers-color-scheme).
   Load it in <head> (no defer) so the theme is applied before first paint. */
(() => {
  const root = document.documentElement;
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  const THEMES = ["acid", "electro"];
  const NAMES = { acid: "Acid", electro: "Electro dreams" };
  let theme = get("toolbox-theme", "acid");
  if (!THEMES.includes(theme)) theme = "acid";
  const mq = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  let chosen = get("toolbox-mode-v2", "");                  // "" = follow the device
  const deviceMode = () => (mq && mq.matches ? "dark" : "light");
  let mode = chosen === "light" || chosen === "dark" ? chosen : deviceMode();
  let anim = get("toolbox-anim", "off") === "on";

  function paintMeta() {                                     // browser bar colour = page background
    const m = document.querySelector('meta[name="theme-color"]');
    if (m && document.body) m.setAttribute("content", getComputedStyle(document.body).backgroundColor);
  }
  function apply() {
    root.dataset.theme = theme;
    root.dataset.palette = theme;                           // older scripts still watch data-palette
    root.dataset.mode = mode;
    if (anim) root.dataset.anim = "on"; else delete root.dataset.anim;
    paintMeta();
  }
  apply();

  document.addEventListener("DOMContentLoaded", () => {
    /* ---------- theme bar ---------- */
    const bar = document.getElementById("themebar");
    const dots = [];
    let modeBtn, animBtn;
    const refresh = () => {
      dots.forEach((d) => d.setAttribute("aria-pressed", String(d.dataset.t === theme)));
      if (modeBtn) { modeBtn.textContent = mode === "dark" ? "☾" : "☀"; modeBtn.title = mode === "dark" ? "Night: switch to day" : "Day: switch to night"; }
      if (animBtn) animBtn.setAttribute("aria-pressed", String(anim));
      paintMeta();
    };
    if (bar) {
      THEMES.forEach((t) => {
        const b = document.createElement("button");
        b.className = "dot"; b.dataset.t = t; b.type = "button";
        b.title = NAMES[t]; b.setAttribute("aria-label", "Theme: " + NAMES[t]);
        b.onclick = () => { theme = t; set("toolbox-theme", t); apply(); refresh(); };
        dots.push(b); bar.appendChild(b);
      });
      modeBtn = document.createElement("button");
      modeBtn.className = "mode"; modeBtn.type = "button";
      modeBtn.setAttribute("aria-label", "Switch between day and night");
      modeBtn.onclick = () => { mode = mode === "dark" ? "light" : "dark"; chosen = mode; set("toolbox-mode-v2", mode); apply(); refresh(); };
      bar.appendChild(modeBtn);

      // Pages with ambient.js (data-ambient on <body>) have canvas scenes instead of CSS Motion.
      if (!document.body.hasAttribute("data-ambient")) {
        animBtn = document.createElement("button");
        animBtn.className = "toggle"; animBtn.type = "button"; animBtn.textContent = "Motion";
        animBtn.title = "Slow background animation";
        animBtn.onclick = () => { anim = !anim; set("toolbox-anim", anim ? "on" : "off"); apply(); refresh(); };
        bar.appendChild(animBtn);
      }
    }
    refresh();
    // the device switches between light and dark (evening, battery saver): follow it until a choice is made
    if (mq) {
      const follow = () => { if (chosen !== "light" && chosen !== "dark") { mode = deviceMode(); apply(); refresh(); } };
      if (mq.addEventListener) mq.addEventListener("change", follow); else if (mq.addListener) mq.addListener(follow);
    }

    /* ---------- zoom buttons (CSS variable only) ---------- */
    // buttons are found by id (one pair) or by class .zoom-in / .zoom-out (several pairs, e.g. one per tab)
    const zin = document.querySelectorAll("#zoomIn, .zoom-in"), zout = document.querySelectorAll("#zoomOut, .zoom-out");
    if (zin.length && zout.length) {
      const max = parseFloat(document.body.dataset.zoomMax || "1.3");
      let zoom = 1;
      const setZoom = z => { zoom = Math.min(max, Math.max(0.4, z)); root.style.setProperty("--zoom", zoom); };
      zin.forEach(b => { b.onclick = () => setZoom(zoom + 0.1); });
      zout.forEach(b => { b.onclick = () => setZoom(zoom - 0.1); });
    }

    /* ---------- keep the screen awake (ignored if unsupported) ---------- */
    const lock = async () => { try { if ("wakeLock" in navigator) await navigator.wakeLock.request("screen"); } catch (e) {} };
    lock();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") lock(); });
  });
})();
