/* Thumb Calculator: mini calculator.
   Where the browser has Document Picture-in-Picture (Chrome, Edge, recent Firefox on a computer) the calculator
   opens in a small window that stays above every other page: the window holds this same page in "mini" mode
   (thumb.html?mini=1, in a frame), so keys, fan menus and fractions are the very same code. What you type travels
   between the two pages and comes back when the small window is closed. Elsewhere the page itself shrinks to the
   same compact view; it also switches on by itself when the window is made very small (split screen, pop-up view). */
(() => {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const ch = "BroadcastChannel" in window ? new BroadcastChannel("thumb-mini") : null;
  const looks = () => ({ theme: root.dataset.theme, mode: root.dataset.mode });

  /* ================= inside the small window ================= */
  if (root.classList.contains("embedded")) {
    addEventListener("DOMContentLoaded", () => {
      const T = window.ThumbCalc;
      if (!T || !ch) return;
      ch.onmessage = (e) => {
        const m = e.data || {};
        if (m.t === "state" && m.s) T.restore(m.s);
        if (m.t === "look" && m.d) {
          if (m.d.theme) { root.dataset.theme = m.d.theme; root.dataset.palette = m.d.theme; }
          if (m.d.mode) root.dataset.mode = m.d.mode;
        }
      };
      T.onChange((s) => ch.postMessage({ t: "snap", s }));
      ch.postMessage({ t: "hello" });
    });
    return;
  }

  /* ================= the page that opens it ================= */
  const btn = $("miniBtn"), back = $("miniBack"), backHome = $("floatBack");
  let pip = null, opening = false, last = null;
  let manual = false;       // compact view asked with the button (no floating window available)
  let dismissed = false;    // the user left the automatic compact view
  const small = matchMedia("(max-width: 300px), (max-height: 460px)");
  const T = () => window.ThumbCalc;

  function paintBtn() {
    const compact = !pip && root.classList.contains("mini");
    btn.textContent = pip ? "⧉ Close mini" : compact ? "⧉ Full size" : "⧉ Mini";
    btn.setAttribute("aria-pressed", String(!!pip || compact));
  }
  function layout() {
    if (pip) return;
    if (!small.matches) dismissed = false;
    root.classList.toggle("mini", manual || (small.matches && !dismissed));
    paintBtn();
  }
  if (small.addEventListener) small.addEventListener("change", layout); else small.addListener(layout);
  back.addEventListener("click", () => { manual = false; dismissed = small.matches; layout(); });

  if (ch) ch.onmessage = (e) => {
    const m = e.data || {};
    if (!pip) return;
    if (m.t === "hello") {                                  // the small window is ready: give it what is typed here
      ch.postMessage({ t: "state", s: T().snapshot() });
      ch.postMessage({ t: "look", d: looks() });
    }
    if (m.t === "snap") last = m.s;
  };

  /* the small window follows day/night and the theme chosen here */
  const paintLook = () => {
    if (!pip) return;
    ch && ch.postMessage({ t: "look", d: looks() });
    requestAnimationFrame(() => { try { pip.document.body.style.background = getComputedStyle(document.body).backgroundColor; } catch (e) {} });
  };
  new MutationObserver(paintLook).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-mode"] });

  async function floatOut() {
    const w = await window.documentPictureInPicture.requestWindow({ width: 320, height: 500 });
    pip = w; last = T().snapshot();
    const doc = w.document;
    doc.documentElement.lang = "en";
    doc.title = "Thumb Calculator";
    const st = doc.createElement("style");
    st.textContent = "html,body{margin:0;height:100%;overflow:hidden}iframe{display:block;border:0;width:100%;height:100%}";
    doc.head.appendChild(st);
    doc.body.style.background = getComputedStyle(document.body).backgroundColor;
    const f = doc.createElement("iframe");
    f.title = "Thumb Calculator";
    f.src = new URL("thumb.html?mini=1", location.href).href;
    doc.body.appendChild(f);
    root.classList.remove("mini"); root.classList.add("floating");
    w.addEventListener("pagehide", () => {                  // closed by the user: bring the calculation home
      pip = null; root.classList.remove("floating");
      if (last) T().restore(last);
      paintBtn(); layout();
    });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    paintBtn();
  }

  btn.addEventListener("click", async () => {
    if (pip) { pip.close(); return; }
    if (manual || root.classList.contains("mini")) { manual = false; dismissed = small.matches; layout(); return; }
    if (opening) return;
    opening = true;
    try {
      if (!("documentPictureInPicture" in window) || !ch) throw new Error("unsupported");
      await floatOut();
    } catch (e) {
      manual = true; layout();
    } finally { opening = false; }
  });
  backHome.addEventListener("click", () => { if (pip) pip.close(); });
  addEventListener("pagehide", () => { if (pip) pip.close(); });
  layout();
})();
