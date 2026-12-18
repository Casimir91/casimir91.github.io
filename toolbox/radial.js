/* Radial ("pie") menu for keys: hold a key (or flick it), the hidden keys fan out above the thumb,
   slide towards one and release. A short tap is left alone, so the key's own click handler still runs.
   attachRadial(button, [{ l: "<html label>", aria, ...anything }], (item) => ...)
   Two rings: an item may carry `outer: { l, ... }`. Slide further out (past ~107 px) on the same angle to
   pick the outer item instead (e.g. sin → sin⁻¹). onPick gets whichever item was chosen.            */

const ARC = { 1: [0], 2: [-26, 26], 3: [-48, 0, 48], 4: [-66, -22, 22, 66] };   // degrees around the "up" direction
let overlay = null;
let active = null;          // the gesture in progress: { id, end(commit, quiet) } – there is only ever one

/* Safety nets: if a release is never reported (mouse let go outside the window, window loses focus, tab hidden),
   the fan must not stay on screen. */
const dropActive = () => { if (active) active.end(false, true); };
addEventListener("blur", dropActive);
addEventListener("pagehide", dropActive);
document.addEventListener("visibilitychange", () => { if (document.hidden) dropActive(); });
addEventListener("pointerup", (e) => { if (active && e.pointerId === active.id) active.end(true, false); });
addEventListener("pointercancel", (e) => { if (active && e.pointerId === active.id) active.end(false, false); });
addEventListener("keydown", (e) => { if (e.key === "Escape") dropActive(); });
const clearOverlay = () => { document.querySelectorAll(".radial").forEach((n) => n.remove()); overlay = null; };

function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

export function attachRadial(btn, items, onPick, opts = {}) {
  const HOLD = opts.hold ?? 220, FLICK = 14;
  const baseR = opts.radius ?? (items.length > 3 ? 88 : 74), baseR2 = opts.radius2 ?? 150;
  const two = items.some((it) => it.outer);
  let R = baseR, R2 = baseR2, SPLIT = (R + R2) / 2, FAR = two ? 290 : 210;
  const geom = () => {                                                   // the mini window is small: a smaller fan (checked at each opening)
    const k = document.documentElement.classList.contains("mini") ? 0.8 : 1;
    R = baseR * k; R2 = baseR2 * k; SPLIT = (R + R2) / 2; FAR = (two ? 290 : 210) * k;
  };
  btn.classList.add("has-alt");
  btn.dataset.alts = String(items.length);
  if (items.some((it) => it.outer)) btn.dataset.rings = "2";
  let st = null, skipClick = false;

  btn.addEventListener("contextmenu", (e) => e.preventDefault());       // no long-press menu, no text callout
  btn.addEventListener("click", (e) => {                                 // a gesture that picked a petal must not also press the key
    if (skipClick) { skipClick = false; e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  const centre = () => { const r = btn.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  function open() {
    if (!st || st.open) return;
    clearTimeout(st.timer); geom();
    st.open = true; st.c = centre();
    const vw = window.innerWidth;
    let shift = 0;                                                       // near a screen edge: lean the fan inwards
    const lean = items.length > 3 ? 36 : 42;
    if (st.c.x < R + 28) shift = lean; else if (st.c.x > vw - R - 28) shift = -lean;
    const arc = ARC[Math.min(4, items.length)] || ARC[4];
    st.angles = arc.slice(0, items.length).map((a) => a + shift);        // 0 = straight up
    clearOverlay();
    overlay = document.createElement("div");
    overlay.className = "radial";
    overlay.setAttribute("aria-hidden", "true");
    const mk = (it, i, rad, cls) => {
      const a = (st.angles[i] - 90) * Math.PI / 180;
      const x = Math.max(30, Math.min(vw - 30, st.c.x + rad * Math.cos(a)));
      const y = Math.max(30, st.c.y + rad * Math.sin(a));
      const p = document.createElement("div");
      p.className = "petal" + cls; p.innerHTML = it.l;
      p.style.left = x + "px"; p.style.top = y + "px"; p.style.animationDelay = i * 25 + (cls ? 90 : 0) + "ms";
      overlay.appendChild(p);
      return p;
    };
    st.petals = items.map((it, i) => mk(it, i, R, ""));
    st.outers = items.map((it, i) => (it.outer ? mk(it.outer, i, R2, " outer") : null));
    const ring = document.createElement("div");
    ring.className = "radial-origin"; ring.style.left = st.c.x + "px"; ring.style.top = st.c.y + "px";
    overlay.appendChild(ring);
    document.body.appendChild(overlay);
    btn.classList.add("radial-open");
    st.guard = setTimeout(() => finish(false, true), 15000);          // last resort
    buzz(10);
  }

  function select(e) {
    const dx = e.clientX - st.c.x, dy = e.clientY - st.c.y, d = Math.hypot(dx, dy);
    let sel = -1;
    st.cancel = d > FAR;
    if (d > 26 && !st.cancel) {
      const ang = Math.atan2(dx, -dy) * 180 / Math.PI;                    // 0 = up, positive = right
      let best = 999;
      st.angles.forEach((a, i) => {
        const diff = Math.abs(((ang - a + 540) % 360) - 180);
        if (diff < best) { best = diff; sel = i; }
      });
      if (best > 50) sel = -1;
    }
    const out = sel >= 0 && !!items[sel].outer && d >= SPLIT;
    if (sel !== st.sel || out !== st.out) {
      st.sel = sel; st.out = out; buzz(out ? 12 : 6);
      st.petals.forEach((p, i) => p.classList.toggle("on", i === sel && !out));
      st.outers.forEach((p, i) => p && p.classList.toggle("on", i === sel && out));
    }
    overlay.classList.toggle("cancel", st.cancel);
  }

  function finish(commit, quiet) {
    if (!st) return;
    clearTimeout(st.timer); clearTimeout(st.guard);
    const s = st; st = null;
    if (active && active.id === s.id) active = null;
    try { btn.releasePointerCapture(s.id); } catch (e) {}
    if (!s.open) return;
    clearOverlay();
    btn.classList.remove("radial-open");
    if (quiet) return;                                                   // aborted by a safety net: nothing typed, the next tap must still work
    if (commit && s.sel >= 0 && !s.cancel) {
      skipClick = true; setTimeout(() => { skipClick = false; }, 450);
      onPick(s.out ? items[s.sel].outer : items[s.sel]);
    } else if (!commit || s.cancel) {
      skipClick = true; setTimeout(() => { skipClick = false; }, 450);   // cancelled: nothing is typed
    }
    /* released on the key itself: the normal click goes through */
  }

  btn.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dropActive(); if (st) finish(false, true);                            // a release was lost earlier: clean up first
    st = { id: e.pointerId, x: e.clientX, y: e.clientY, open: false, sel: -1, out: false };
    active = { id: e.pointerId, end: (commit, quiet) => finish(commit, quiet) };
    st.timer = setTimeout(open, HOLD);
    try { btn.setPointerCapture(e.pointerId); } catch (err) {}
  });
  btn.addEventListener("pointermove", (e) => {
    if (!st || e.pointerId !== st.id) return;
    if (e.pointerType === "mouse" && e.buttons === 0) { finish(false, true); return; }   // button was released outside the page
    if (!st.open) {
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < FLICK) return;
      open();
    }
    select(e);
  });
  btn.addEventListener("pointerup", (e) => { if (st && e.pointerId === st.id) finish(true); });
  btn.addEventListener("pointercancel", (e) => { if (st && e.pointerId === st.id) finish(false); });
  btn.addEventListener("lostpointercapture", (e) => { if (st && st.open && e.pointerId === st.id) finish(false, true); });
}
