/* Ardesia core: a vector whiteboard on one <canvas>.
   Used by board.html (full page, virtual 1920×1080 pages, PDF export) and by ardesia-mini.js
   (transparent layer over a slide, page = the window).
   Objects live in page units:  stroke {t:"s",pts:[x,y,…],c,w,hl}  ·  vector {t:"v",x1,y1,x2,y2,c,w}  ·  graph {t:"g",…} (ardesia-graph.js).
   Every change takes a JSON snapshot (undo/redo) and is saved to localStorage. */
import * as G from "./ardesia-graph.js";
import { buildPdf, canvasToPdfPage } from "./ardesia-pdf.js";

export const PAGE_W = 1920, PAGE_H = 1080;
export const INK_NAMES = ["fg", "red", "blue", "green", "orange", "purple"];
const INK = {
  light: { red: "#d93a2b", blue: "#1f5fbf", green: "#1a8a3a", orange: "#e07a10", purple: "#7a3fc0" },
  dark: { red: "#ff6b5c", blue: "#6cb4ff", green: "#5fe08a", orange: "#ffa94d", purple: "#c3a0ff" },
};
const CURVES = {
  light: ["#2f6fb0", "#c2562e", "#c23f87", "#6f4fc0", "#b8860b", "#1f8f93"],
  dark: ["#6cb4ff", "#ff8a5c", "#ff7ac6", "#b79cff", "#ffd166", "#5eead4"],
};
export const PEN_W = [3, 6, 12], HL_W = [24, 38, 58], VEC_W = [6, 10, 16], ERASER_R = [16, 30, 56];

/* ---------- theme ---------- */
const hexRgb = (h) => { h = String(h || "").trim(); const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h); if (!m) return null; let s = m[1]; if (s.length === 3) s = s.replace(/./g, "$&$&"); return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]; };
const rgba = (h, a) => { const c = hexRgb(h) || [128, 128, 128]; return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
export function makeTheme(mode, { fg, bg, card, acc }) {
  return {
    mode, fg, bg, card, acc, plot: card, asym: acc,
    ink: { fg, ...INK[mode] }, curves: CURVES[mode],
    grid: rgba(fg, 0.1), grid2: rgba(fg, 0.22), axis: rgba(fg, 0.7), text: rgba(fg, 0.85),
  };
}
export const EXPORT_THEME = makeTheme("light", { fg: "#1f2322", bg: "#ffffff", card: "#f4f6f3", acc: "#00872a" });
export function cssTheme() {
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  const mode = document.documentElement.dataset.mode === "dark" ? "dark" : "light";
  const d = mode === "dark";
  const pick = (n, f) => (hexRgb(v(n)) ? v(n) : f);
  return makeTheme(mode, { fg: pick("--fg", d ? "#ffffff" : "#1f2322"), bg: pick("--bg", d ? "#071d19" : "#f4f6f1"), card: pick("--card", d ? "#0c2823" : "#f3f5f3"), acc: pick("--primary", d ? "#c6f432" : "#009b28") });
}
const inkColor = (th, c) => th.ink[c] || c;

/* ---------- geometry ---------- */
const distSeg = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
};
function bbox(o) {
  if (o.t === "g") return { x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  if (o.t === "s") for (let i = 0; i < o.pts.length; i += 2) add(o.pts[i], o.pts[i + 1]);
  else { add(o.x1, o.y1); add(o.x2, o.y2); }
  const r = o.t === "v" ? Math.max(o.w, o.w * 1.7) : o.w / 2;
  return { x0: x0 - r, y0: y0 - r, x1: x1 + r, y1: y1 + r };
}
function hitObj(o, x, y, tol) {
  if (o.t === "g") return G.graphHit(o, x, y);
  if (o.t === "v") return distSeg(x, y, o.x1, o.y1, o.x2, o.y2) <= tol + o.w * 0.9;
  const p = o.pts, r = tol + o.w / 2;
  if (p.length <= 2) return Math.hypot(x - p[0], y - p[1]) <= r;
  for (let i = 0; i + 3 < p.length; i += 2) if (distSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= r) return true;
  return false;
}
function moveObj(o, dx, dy) {
  if (o.t === "s") for (let i = 0; i < o.pts.length; i += 2) { o.pts[i] += dx; o.pts[i + 1] += dy; }
  else if (o.t === "v") { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; }
  else { o.x += dx; o.y += dy; }
}
function scaleObj(o, k, ax, ay) {
  if (o.t === "s") { for (let i = 0; i < o.pts.length; i += 2) { o.pts[i] = ax + (o.pts[i] - ax) * k; o.pts[i + 1] = ay + (o.pts[i + 1] - ay) * k; } o.w = Math.max(1.5, o.w * k); }
  else if (o.t === "v") { o.x1 = ax + (o.x1 - ax) * k; o.y1 = ay + (o.y1 - ay) * k; o.x2 = ax + (o.x2 - ax) * k; o.y2 = ay + (o.y2 - ay) * k; o.w = Math.max(2, o.w * k); }
  else G.scaleGraph(o, k, ax, ay);
}
function rotateObj(o, a, cx, cy) {
  const c = Math.cos(a), sn = Math.sin(a), rx = (x, y) => cx + (x - cx) * c - (y - cy) * sn, ry = (x, y) => cy + (x - cx) * sn + (y - cy) * c;
  if (o.t === "s") for (let i = 0; i < o.pts.length; i += 2) { const x = o.pts[i], y = o.pts[i + 1]; o.pts[i] = rx(x, y); o.pts[i + 1] = ry(x, y); }
  else if (o.t === "v") { const a1 = [rx(o.x1, o.y1), ry(o.x1, o.y1)], a2 = [rx(o.x2, o.y2), ry(o.x2, o.y2)]; o.x1 = a1[0]; o.y1 = a1[1]; o.x2 = a2[0]; o.y2 = a2[1]; }
}
/* Eraser: cut the part of a stroke inside the circle (cx, cy, r). Returns the remaining pieces
   (arrays of points), or null if the circle does not touch the stroke. */
function splitStroke(o, cx, cy, r) {
  const P = o.pts, n = P.length / 2, pieces = [];
  let cur = [], touched = false;
  const flush = () => { if (cur.length >= 4) pieces.push(cur); cur = []; };
  if (n === 1) return Math.hypot(P[0] - cx, P[1] - cy) <= r ? [] : null;
  if (Math.hypot(P[0] - cx, P[1] - cy) > r) cur = [P[0], P[1]]; else touched = true;
  for (let i = 1; i < n; i++) {
    const px = P[2 * i - 2], py = P[2 * i - 1], qx = P[2 * i], qy = P[2 * i + 1];
    const dx = qx - px, dy = qy - py, fx = px - cx, fy = py - cy;
    const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - r * r, disc = b * b - 4 * a * c;
    let t1 = 2, t2 = -1;
    if (a > 0 && disc > 0) { const q = Math.sqrt(disc); t1 = (-b - q) / (2 * a); t2 = (-b + q) / (2 * a); }
    if (!(t1 < 1 && t2 > 0)) { if (cur.length || !touched) cur.push(qx, qy); else if (!touched) cur = [qx, qy]; continue; }
    touched = true;
    if (t1 > 0) { cur.push(px + dx * t1, py + dy * t1); flush(); }
    else cur = [];
    if (t2 < 1) cur = [px + dx * t2, py + dy * t2, qx, qy];
    else cur = [];
  }
  flush();
  return touched ? pieces : null;
}
function samplePts(o) {
  if (o.t === "g") return [[o.x + o.w / 2, o.y + o.h / 2]];
  if (o.t === "v") return [[o.x1, o.y1], [o.x2, o.y2], [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2]];
  const n = o.pts.length / 2, step = Math.max(1, Math.floor(n / 40)), out = [];
  for (let i = 0; i < n; i += step) out.push([o.pts[2 * i], o.pts[2 * i + 1]]);
  return out;
}
function inPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/* ---------- drawing of objects ---------- */
function drawStroke(ctx, o, th) {
  const p = o.pts, col = inkColor(th, o.c);
  ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = o.w;
  if (o.hl) ctx.globalAlpha = 0.38;
  if (p.length <= 2) { ctx.beginPath(); ctx.arc(p[0], p[1], o.w / 2, 0, 7); ctx.fill(); }
  else {
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length - 2; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    ctx.lineTo(p[p.length - 2], p[p.length - 1]); ctx.stroke();
  }
  ctx.restore();
}
function drawVector(ctx, o, th) {
  const dx = o.x2 - o.x1, dy = o.y2 - o.y1, L = Math.hypot(dx, dy);
  if (L < 1) return;
  const ux = dx / L, uy = dy / L, hl = Math.min(Math.max(o.w * 3.6, 26), L * 0.85), hw = hl * 0.46;
  const bx = o.x2 - ux * hl, by = o.y2 - uy * hl, col = inkColor(th, o.c);
  ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = o.w; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(bx + ux * 3, by + uy * 3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(o.x2, o.y2); ctx.lineTo(bx - uy * hw, by + ux * hw); ctx.lineTo(bx + uy * hw, by - ux * hw); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawObj(ctx, o, th, ev) {
  if (o.t === "s") drawStroke(ctx, o, th);
  else if (o.t === "v") drawVector(ctx, o, th);
  else G.drawGraph(ctx, o, th, ev);
}
const mod5 = (k) => ((k % 5) + 5) % 5;
function drawGridLines(ctx, r, g, th) {
  if (g.kind === "none") return;
  const s = g.size, kx0 = Math.floor(r.x0 / s), kx1 = Math.ceil(r.x1 / s), ky0 = Math.floor(r.y0 / s), ky1 = Math.ceil(r.y1 / s);
  ctx.save();
  if (g.kind === "dots") {
    if ((kx1 - kx0) * (ky1 - ky0) > 9000) { ctx.restore(); return; }
    ctx.fillStyle = th.grid2;
    for (let kx = kx0; kx <= kx1; kx++) for (let ky = ky0; ky <= ky1; ky++) { ctx.beginPath(); ctx.arc(kx * s, ky * s, 2.6, 0, 7); ctx.fill(); }
  } else {
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath(); ctx.strokeStyle = pass ? th.grid2 : th.grid; ctx.lineWidth = pass ? 2.2 : 1.4;
      for (let k = ky0; k <= ky1; k++) if ((mod5(k) === 0) === !!pass) { const y = Math.round(k * s) + 0.5; ctx.moveTo(r.x0, y); ctx.lineTo(r.x1, y); }
      if (g.kind === "grid") for (let k = kx0; k <= kx1; k++) if ((mod5(k) === 0) === !!pass) { const x = Math.round(k * s) + 0.5; ctx.moveTo(x, r.y0); ctx.lineTo(x, r.y1); }
      ctx.stroke();
    }
  }
  ctx.restore();
}
/* the board without any interface: background, grid, objects, over the world rectangle `rect` (ctx already in world units) */
function paintPage(ctx, page, th, { rect, grid, bg = true, exclude = null, ev = {} }) {
  ctx.save(); ctx.beginPath(); ctx.rect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0); ctx.clip();
  if (bg) { ctx.fillStyle = th.bg; ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0); }
  drawGridLines(ctx, rect, grid, th);
  for (const o of page.objs) { if (exclude && exclude.has(o)) continue; drawObj(ctx, o, th, ev); }
  ctx.restore();
}
/* what a PDF page shows: the 1920×1080 frame plus everything drawn outside it, in 16:9 */
function contentRect(pg) {
  let x0 = 0, y0 = 0, x1 = PAGE_W, y1 = PAGE_H, out = false;
  for (const o of pg.objs) { const b = bbox(o); if (b.x0 < x0 || b.y0 < y0 || b.x1 > x1 || b.y1 > y1) out = true; x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
  if (out) { x0 -= 40; y0 -= 40; x1 += 40; y1 += 40; }
  let w = x1 - x0, h = y1 - y0;
  if (w / h > 16 / 9) { const nh = (w * 9) / 16; y0 -= (nh - h) / 2; y1 = y0 + nh; } else { const nw = (h * 16) / 9; x0 -= (nw - w) / 2; x1 = x0 + nw; }
  return { x0, y0, x1, y1 };
}

/* ====================================================================== */
export function createBoard(canvas, opts = {}) {
  const virtual = opts.virtual !== false;
  const tools = opts.tools || ["select", "hand", "pen", "hl", "eraser", "lasso", "vector", "graph"];
  const getTheme = opts.theme || cssTheme;
  const emit = (type, data) => { try { opts.onChange && opts.onChange(type, data); } catch (e) { console.error(e); } };

  let doc = { pages: [{ objs: [] }], cur: 0 };
  let grid = { kind: opts.grid || "grid", size: 48, snap: true };
  let tool = opts.tool || "pen", color = "fg", sizeIdx = 1, opaque = !opts.transparent;
  let sel = [], clip = null, active = null, label = null;      // selection, clipboard, active graph, tapped point
  let gesture = null, live = new Set();
  const ptrs = new Map();
  let W = 0, H = 0, dpr = 1, PW = PAGE_W, PH = PAGE_H, view = { s: 1, ox: 0, oy: 0 }, fit = { ox: 0, oy: 0 }, baseS = 1;
  const newPan = () => ({ x: 0, y: 0, z: 1 });
  const pans = [newPan()];                                // per page: world point at the top-left of the window
  const base = document.createElement("canvas");
  let baseDirty = true, raf = 0, destroyed = false;
  /* pen detection: once a pen is seen, fingers only move/zoom the board (palm rejection) */
  const palmKey = "ardesia-palm", penKey = "ardesia-penseen";
  let palmMode = "auto", penSeen = false, lastPen = 0, tempTool = null, hoverEr = false;
  const penDown = new Set();
  try { palmMode = localStorage.getItem(palmKey) || "auto"; penSeen = localStorage.getItem(penKey) === "1"; } catch (e) {}
  const palmOn = () => palmMode === "on" || (palmMode === "auto" && penSeen);
  const penBusy = () => penDown.size > 0 || performance.now() - lastPen < 600;
  function markPen() { lastPen = performance.now(); if (!penSeen) { penSeen = true; try { localStorage.setItem(penKey, "1"); } catch (e) {} emit("state"); } }
  const penBtn = (e) => e.pointerType === "pen" && (e.buttons & 34 || e.button === 5);         // barrel button (S Pen) or eraser end
  const tt = () => tempTool || tool;
  let hover = null;                                              // eraser circle

  const page = () => doc.pages[doc.cur];
  const th = () => getTheme();

  /* ---------- history + storage ---------- */
  const hist = []; let hi = -1;
  const snap = () => JSON.stringify({ pages: doc.pages, cur: doc.cur }, G.replacer);
  let saveT = 0;
  function save() {
    if (!opts.storageKey) return;
    clearTimeout(saveT);
    saveT = setTimeout(() => { try { localStorage.setItem(opts.storageKey, JSON.stringify({ v: 1, pages: doc.pages, cur: doc.cur, pans, grid, color, size: sizeIdx, tool }, G.replacer)); } catch (e) {} }, 400);
  }
  function commit() {
    const s = snap();
    if (hist[hi] !== s) { hist.length = hi + 1; hist.push(s); if (hist.length > 80) hist.shift(); hi = hist.length - 1; }
    save(); emit("state");
  }
  function restore(i) {
    const d = JSON.parse(hist[i]);
    doc.pages = d.pages; doc.cur = Math.min(d.cur, d.pages.length - 1); applyPan();
    sel = []; live.clear(); active = null; label = null; baseDirty = true; requestRender(); emit("selection"); emit("graph", null); emit("state");
  }
  const undo = () => { if (hi > 0) { hi--; restore(hi); save(); } };
  const redo = () => { if (hi < hist.length - 1) { hi++; restore(hi); save(); } };

  /* ---------- layout / render ---------- */
  const fixPans = () => { while (pans.length < doc.pages.length) pans.push(newPan()); pans.length = doc.pages.length; };
  function applyPan() { fixPans(); const p = pans[doc.cur], s = baseS * (p.z || 1); view = { s, ox: fit.ox - p.x * s, oy: fit.oy - p.y * s }; }
  /* set the view (scale and screen offset of the page origin) and remember it for this page */
  function setView(s, ox, oy) { const p = pans[doc.cur]; s = Math.max(baseS * 0.25, Math.min(baseS * 8, s)); view = { s, ox, oy }; p.z = s / baseS; p.x = (fit.ox - ox) / s; p.y = (fit.oy - oy) / s; baseDirty = true; }
  const isSel = () => tool === "lasso" || tool === "select";
  const cursorFor = (t) => (t === "eraser" ? "none" : t === "hand" ? "grab" : t === "lasso" || t === "select" || t === "graph" ? "default" : "crosshair");
  function resize() {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = base.width = Math.max(1, Math.round(W * dpr)); canvas.height = base.height = Math.max(1, Math.round(H * dpr));
    if (virtual) { PW = PAGE_W; PH = PAGE_H; const s = Math.min(W / PW, H / PH) || 1; baseS = s; view = { s, ox: 0, oy: 0 }; fit = { ox: (W - PW * s) / 2, oy: (H - PH * s) / 2 }; applyPan(); }
    else { PW = W; PH = H; baseS = 1; view = { s: 1, ox: 0, oy: 0 }; fit = { ox: 0, oy: 0 }; }
    baseDirty = true; requestRender(); emit("layout"); emit("selection");
  }
  function requestRender() { if (!raf && !destroyed) raf = requestAnimationFrame(render); }
  const setPageT = (ctx) => ctx.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.ox, dpr * view.oy);
  function ensureBase() {
    if (!baseDirty) return;
    baseDirty = false;
    const t = th(), ctx = base.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, base.width, base.height);
    setPageT(ctx);
    const x0 = -view.ox / view.s, y0 = -view.oy / view.s;
    paintPage(ctx, page(), t, { rect: { x0, y0, x1: x0 + W / view.s, y1: y0 + H / view.s }, grid, bg: opaque, exclude: live, ev: { th: t } });
  }
  const selBox = () => {
    if (!sel.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const o of sel) { const b = bbox(o); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
    return { x0, y0, x1, y1 };
  };
  function render() {
    raf = 0; if (destroyed) return;
    ensureBase();
    const t = th(), ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(base, 0, 0);
    setPageT(ctx);
    ctx.save();
    for (const o of page().objs) if (live.has(o)) drawObj(ctx, o, t, { th: t, live: true, label: o === active ? label : null });
    if (gesture) {
      if (gesture.kind === "draw") drawStroke(ctx, gesture.obj, t);
      else if (gesture.kind === "vec") drawVector(ctx, gesture.obj, t);
      else if (gesture.kind === "lasso" && gesture.pts.length > 3) {
        const p = gesture.pts; ctx.save(); ctx.strokeStyle = t.acc; ctx.lineWidth = 3 / view.s; ctx.setLineDash([10 / view.s, 7 / view.s]); ctx.fillStyle = rgba(hexRgb(t.acc) ? t.acc : "#888888", 0.1);
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      }
    }
    if ((tt() === "eraser" || hoverEr) && hover) { ctx.strokeStyle = t.fg; ctx.lineWidth = 2 / view.s; ctx.beginPath(); ctx.arc(hover.x, hover.y, eraserR(), 0, 7); ctx.stroke(); }
    const b = selBox();
    if (b && isSel()) {
      const pad = 10 / view.s, hs = 15 / view.s;
      ctx.strokeStyle = t.acc; ctx.lineWidth = 3 / view.s; ctx.setLineDash([12 / view.s, 8 / view.s]);
      ctx.strokeRect(b.x0 - pad, b.y0 - pad, b.x1 - b.x0 + 2 * pad, b.y1 - b.y0 + 2 * pad); ctx.setLineDash([]);
      ctx.fillStyle = t.acc; ctx.strokeStyle = t.bg; ctx.lineWidth = 3 / view.s;
      if (sel.length === 1 && sel[0].t === "v") for (const [x, y] of [[sel[0].x1, sel[0].y1], [sel[0].x2, sel[0].y2]]) { ctx.beginPath(); ctx.arc(x, y, hs, 0, 7); ctx.fill(); ctx.stroke(); }
      else { ctx.beginPath(); ctx.rect(b.x1 + pad - hs, b.y1 + pad - hs, 2 * hs, 2 * hs); ctx.fill(); ctx.stroke(); }
      if (!sel.some((o) => o.t === "g") && !(sel.length === 1 && sel[0].t === "v")) {      // rotation handle above the box
        const cx = (b.x0 + b.x1) / 2, ry = b.y0 - pad - 50 / view.s;
        ctx.strokeStyle = t.acc; ctx.lineWidth = 3 / view.s; ctx.beginPath(); ctx.moveTo(cx, b.y0 - pad); ctx.lineTo(cx, ry + hs); ctx.stroke();
        ctx.fillStyle = t.acc; ctx.strokeStyle = t.bg; ctx.beginPath(); ctx.arc(cx, ry, hs, 0, 7); ctx.fill(); ctx.lineWidth = 3 / view.s; ctx.stroke();
        ctx.strokeStyle = t.bg; ctx.lineWidth = 3.2 / view.s; ctx.beginPath(); ctx.arc(cx, ry, hs * 0.5, -2.4, 1.6); ctx.stroke();
        ctx.fillStyle = t.bg; ctx.beginPath(); const ex = cx + Math.cos(1.6) * hs * 0.5, ey = ry + Math.sin(1.6) * hs * 0.5; ctx.moveTo(ex - hs * 0.34, ey - hs * 0.05); ctx.lineTo(ex + hs * 0.1, ey + hs * 0.34); ctx.lineTo(ex + hs * 0.3, ey - hs * 0.28); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  /* ---------- helpers ---------- */
  const eraserR = () => (ERASER_R[sizeIdx] * baseS) / view.s;      // constant on the screen, whatever the zoom
  const toPage = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - view.ox) / view.s, y: (e.clientY - r.top - view.oy) / view.s }; };
  const snapPt = (p) => (grid.kind !== "none" && grid.snap && opaque ? { x: Math.round(p.x / grid.size) * grid.size, y: Math.round(p.y / grid.size) * grid.size } : p);
  const dirty = () => { baseDirty = true; requestRender(); };
  const topAt = (x, y, tol) => { const ob = page().objs; for (let i = ob.length - 1; i >= 0; i--) if (hitObj(ob[i], x, y, tol)) return ob[i]; return null; };
  const graphAt = (x, y) => { const ob = page().objs; for (let i = ob.length - 1; i >= 0; i--) if (ob[i].t === "g" && G.graphHit(ob[i], x, y)) return ob[i]; return null; };
  function setActive(o) { if (active !== o) { active = o; label = null; emit("graph", o); } }
  function selectObjs(list) {
    sel = list; emit("selection");
    setActive(sel.length === 1 && sel[0].t === "g" ? sel[0] : null);
    requestRender();
  }

  /* ---------- tools ---------- */
  function eraseAt(x, y) {
    const r = eraserR(), out = []; let changed = false;
    for (const o of page().objs) {
      if (o.t === "g" || !hitObj(o, x, y, r)) { out.push(o); continue; }
      if (o.t === "v") { changed = true; continue; }                 // an arrow goes away whole
      const pieces = splitStroke(o, x, y, r + o.w / 2);
      if (!pieces) { out.push(o); continue; }
      changed = true;
      for (const pts of pieces) out.push({ t: "s", pts, c: o.c, w: o.w, hl: o.hl });
    }
    if (changed) { page().objs = out; sel = sel.filter((o) => out.includes(o)); gesture.erased = true; dirty(); }
  }
  function startGestureDown(e) {
    const p = toPage(e);
    switch (tt()) {
      case "pen": case "hl": {
        const hl = tool === "hl", w = (hl ? HL_W : PEN_W)[sizeIdx];
        gesture = { kind: "draw", id: e.pointerId, obj: { t: "s", pts: [p.x, p.y], c: color, w, hl } };
        break;
      }
      case "eraser": gesture = { kind: "erase", id: e.pointerId, last: p }; eraseAt(p.x, p.y); break;
      case "vector": { const q = snapPt(p); gesture = { kind: "vec", id: e.pointerId, obj: { t: "v", x1: q.x, y1: q.y, x2: q.x, y2: q.y, c: color, w: VEC_W[sizeIdx] } }; break; }
      case "lasso": case "select": return downLasso(e, p);
      case "graph": return downGraph(e, p);
      case "hand": return downHand(e, p);
    }
    requestRender();
  }
  function downLasso(e, p) {
    const b = selBox(), pad = 10 / view.s, hs = 22 / view.s;
    if (sel.length === 1 && sel[0].t === "v") {
      const v = sel[0];
      for (const end of [2, 1]) { const x = end === 1 ? v.x1 : v.x2, y = end === 1 ? v.y1 : v.y2; if (Math.hypot(p.x - x, p.y - y) < hs * 1.4) { gesture = { kind: "endpt", id: e.pointerId, end }; return; } }
    }
    if (b && !sel.some((o) => o.t === "g") && !(sel.length === 1 && sel[0].t === "v")) {
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, ry = b.y0 - pad - 50 / view.s;
      if (Math.hypot(p.x - cx, p.y - ry) < hs * 1.5) {
        gesture = { kind: "rotate", id: e.pointerId, cx, cy, a0: Math.atan2(p.y - cy, p.x - cx), orig: sel.map((o) => JSON.stringify(o, G.replacer)) };
        sel.forEach((o) => live.add(o)); dirty(); return;
      }
    }
    if (b && Math.abs(p.x - (b.x1 + pad)) < hs * 1.6 && Math.abs(p.y - (b.y1 + pad)) < hs * 1.6 && !(sel.length === 1 && sel[0].t === "v")) {
      gesture = { kind: "scale", id: e.pointerId, ax: b.x0, ay: b.y0, d0: Math.hypot(p.x - b.x0, p.y - b.y0) || 1, orig: sel.map((o) => JSON.stringify(o, G.replacer)) };
      sel.forEach((o) => live.add(o)); dirty(); return;
    }
    if (b && p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.y >= b.y0 - pad && p.y <= b.y1 + pad) {
      gesture = { kind: "move", id: e.pointerId, last: p, moved: false, start: p }; sel.forEach((o) => live.add(o)); dirty(); return;
    }
    if (tool === "select") {                                      // arrow: press an object to pick it up, or drag a rectangle
      const o = topAt(p.x, p.y, 16 / view.s);
      if (o) { selectObjs([o]); gesture = { kind: "move", id: e.pointerId, last: p, moved: false, start: p }; live.add(o); dirty(); return; }
      selectObjs([]); gesture = { kind: "lasso", id: e.pointerId, pts: [p.x, p.y], rect: true, x0: p.x, y0: p.y }; return;
    }
    selectObjs([]);
    gesture = { kind: "lasso", id: e.pointerId, pts: [p.x, p.y] };
  }
  function downHand(e, p) {
    const o = graphAt(p.x, p.y);
    canvas.style.cursor = "grabbing";
    if (o) { setActive(o); label = null; live.add(o); dirty(); gesture = { kind: "gmove", id: e.pointerId, o, last: p }; }
    else gesture = { kind: "pan", id: e.pointerId, cx: e.clientX, cy: e.clientY };
  }
  function downGraph(e, p) {
    const o = graphAt(p.x, p.y);
    if (!o) {
      if (!tools.includes("graph")) return;
      const vx = -view.ox / view.s, vy = -view.oy / view.s, vw = W / view.s, vh = H / view.s;
      const g = G.newGraph(vw > 1100 ? Math.max(vx + 540, Math.min(vx + vw - 540, p.x)) : p.x, vh > 720 ? Math.max(vy + 350, Math.min(vy + vh - 350, p.y)) : p.y);
      page().objs.push(g); setActive(g); label = null; dirty(); commit(); return;
    }
    setActive(o); label = null;
    const lx = p.x - o.x, ly = p.y - o.y, ti = G.graphTangentAt(o, lx, ly, 46 / Math.max(view.s, 0.3));
    live.add(o); dirty();
    gesture = ti >= 0 ? { kind: "gtan", id: e.pointerId, o, i: ti } : { kind: "gpan", id: e.pointerId, o, last: p, start: p, moved: false };
  }

  function abortGesture() {
    const g = gesture; if (!g) return; gesture = null; tempTool = null;
    switch (g.kind) {
      case "erase": if (g.erased) { selectObjs(sel); commit(); } break;
      case "move": case "scale": case "endpt": case "rotate": live.clear(); dirty(); emit("selection"); commit(); break;
      case "gmove": live.delete(g.o); dirty(); commit(); break;
      case "gpan": case "gtan": live.delete(g.o); dirty(); break;
      case "pan": case "zoom": save(); emit("state"); break;
      default: requestRender();                                   // a stroke, vector or lasso in progress is dropped
    }
  }
  const touchPtrs = () => [...ptrs.values()].filter((q) => q.touch);
  function startZoom() {
    const [a, b] = touchPtrs();
    gesture = { kind: "zoom", touch: true, d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }
  function onDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const touch = e.pointerType === "touch";
    if (e.pointerType === "pen") { markPen(); penDown.add(e.pointerId); if (gesture && gesture.touch) abortGesture(); }
    if (touch && palmOn() && (penBusy() || Math.max(e.width || 0, e.height || 0) > 90 || !virtual)) return;      // palm, sleeve: ignored
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, touch });
    if (gesture) {
      if (gesture.kind === "gpan" && ptrs.size === 2) {           // a second finger on a graph = pinch the graph
        const [a, b] = [...ptrs.values()];
        gesture = { kind: "pinch", o: gesture.o, d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      } else if (virtual && touch && touchPtrs().length === 2 && gesture.kind !== "zoom" && gesture.kind !== "pinch") { abortGesture(); startZoom(); }   // two fingers: zoom the board
      return;
    }
    e.preventDefault();
    label = null;
    if (touch && palmOn()) { gesture = { kind: "pan", touch: true, id: e.pointerId, cx: e.clientX, cy: e.clientY }; return; }   // fingers only move the board
    tempTool = penBtn(e) ? "eraser" : null;
    startGestureDown(e);
  }
  function onMove(e) {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { ...ptrs.get(e.pointerId), x: e.clientX, y: e.clientY });
    if (e.pointerType === "pen") { markPen(); if (gesture && gesture.touch) abortGesture(); const he = !gesture && !!penBtn(e); if (he !== hoverEr) { hoverEr = he; if (!he) hover = null; requestRender(); } }
    if (gesture && gesture.kind === "draw" && !tempTool && penBtn(e)) { gesture = { kind: "erase", id: gesture.id, last: toPage(e) }; tempTool = "eraser"; requestRender(); }   // barrel button pressed during a stroke: the stroke becomes an erase
    if (tt() === "eraser" || hoverEr) { hover = toPage(e); if (!gesture) requestRender(); }
    if (!gesture) return;
    if (gesture.kind === "zoom") {
      const ts = touchPtrs(); if (ts.length < 2) return;
      const [a, b] = ts, d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, r = canvas.getBoundingClientRect(), g = gesture;
      const wx = (g.mid0.x - r.left - view.ox) / view.s, wy = (g.mid0.y - r.top - view.oy) / view.s, s2 = Math.max(baseS * 0.25, Math.min(baseS * 8, view.s * (d / g.d0)));
      setView(s2, mid.x - r.left - wx * s2, mid.y - r.top - wy * s2);
      g.d0 = d; g.mid0 = mid; dirty(); emit("selection"); return;
    }
    if (gesture.kind === "pinch") {
      if (ptrs.size < 2) return;
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const o = gesture.o, r = canvas.getBoundingClientRect();
      G.panGraph(o, (mid.x - gesture.mid0.x) / view.s, (mid.y - gesture.mid0.y) / view.s);
      G.zoomGraph(o, (mid.x - r.left - view.ox) / view.s - o.x, (mid.y - r.top - view.oy) / view.s - o.y, d / gesture.d0);
      gesture.d0 = d; gesture.mid0 = mid; dirty(); return;
    }
    if (e.pointerId !== gesture.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) stepMove(ev);
  }
  function stepMove(e) {
    const p = toPage(e), g = gesture;
    switch (g.kind) {
      case "draw": { const pts = g.obj.pts, n = pts.length; if (Math.hypot(p.x - pts[n - 2], p.y - pts[n - 1]) >= 1.6 / view.s) { pts.push(p.x, p.y); requestRender(); } break; }
      case "erase": { const d = Math.hypot(p.x - g.last.x, p.y - g.last.y), n = Math.max(1, Math.ceil(d / (eraserR() * 0.6))); for (let i = 1; i <= n; i++) eraseAt(g.last.x + ((p.x - g.last.x) * i) / n, g.last.y + ((p.y - g.last.y) * i) / n); g.last = p; hover = p; requestRender(); break; }
      case "vec": { const q = snapPt(p); g.obj.x2 = q.x; g.obj.y2 = q.y; requestRender(); break; }
      case "lasso": if (g.rect) g.pts = [g.x0, g.y0, p.x, g.y0, p.x, p.y, g.x0, p.y]; else g.pts.push(p.x, p.y); requestRender(); break;
      case "pan": { const pn = pans[doc.cur]; pn.x -= (e.clientX - g.cx) / view.s; pn.y -= (e.clientY - g.cy) / view.s; g.cx = e.clientX; g.cy = e.clientY; applyPan(); dirty(); emit("selection"); break; }
      case "gmove": moveObj(g.o, p.x - g.last.x, p.y - g.last.y); g.last = p; requestRender(); break;
      case "rotate": {
        let a = Math.atan2(p.y - g.cy, p.x - g.cx) - g.a0; const st = Math.PI / 12, sn = Math.round(a / st) * st;
        if (Math.abs(a - sn) < 0.05) a = sn;
        sel.forEach((o, i) => { const c = JSON.parse(g.orig[i]); for (const key of Object.keys(o)) delete o[key]; Object.assign(o, c); rotateObj(o, a, g.cx, g.cy); live.add(o); });
        emit("selection"); requestRender(); break;
      }
      case "move": { const dx = p.x - g.last.x, dy = p.y - g.last.y; if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > 4 / view.s) g.moved = true; sel.forEach((o) => moveObj(o, dx, dy)); g.last = p; emit("selection"); requestRender(); break; }
      case "scale": {
        const k = Math.max(0.15, Math.min(8, (Math.hypot(p.x - g.ax, p.y - g.ay) || 1) / g.d0));
        sel.forEach((o, i) => { const c = JSON.parse(g.orig[i]); for (const key of Object.keys(o)) delete o[key]; Object.assign(o, c); scaleObj(o, k, g.ax, g.ay); live.add(o); });
        emit("selection"); requestRender(); break;
      }
      case "endpt": { const v = sel[0], q = snapPt(p); if (g.end === 1) { v.x1 = q.x; v.y1 = q.y; } else { v.x2 = q.x; v.y2 = q.y; } live.add(v); emit("selection"); requestRender(); break; }
      case "gpan": { const o = g.o; if (Math.hypot(p.x - g.start.x, p.y - g.start.y) > 6 / view.s) g.moved = true; if (g.moved) { G.panGraph(o, p.x - g.last.x, p.y - g.last.y); dirty(); } g.last = p; break; }
      case "gtan": { const o = g.o; o.tans[g.i] = G.snapTangentX(o, g.i, G.xAt(o, p.x - o.x)); emit("graphEdit", o); dirty(); break; }
    }
  }
  function onUp(e) {
    ptrs.delete(e.pointerId);
    if (e.pointerType === "pen") { penDown.delete(e.pointerId); lastPen = performance.now(); }
    const g = gesture;
    if (!g) return;
    if (g.kind === "zoom") { if (touchPtrs().length < 2) { gesture = null; save(); emit("state"); emit("selection"); } return; }
    if (g.kind === "pinch") { if (ptrs.size < 2) { live.delete(g.o); gesture = null; dirty(); commit(); emit("graphEdit", g.o); } return; }
    if (e.pointerId !== g.id) return;
    gesture = null; tempTool = null;
    const p = toPage(e);
    switch (g.kind) {
      case "draw": {
        const pts = g.obj.pts; if (pts.length === 2) pts.push(pts[0] + 0.01, pts[1]);
        if (pts.length === 4 && Math.abs(pts[0] - pts[2]) < 0.02) pts.length = 2;
        page().objs.push(g.obj); dirty(); commit(); break;
      }
      case "erase": if (g.erased) { selectObjs(sel); commit(); } break;
      case "vec": { const o = g.obj; if (Math.hypot(o.x2 - o.x1, o.y2 - o.y1) > 14) { page().objs.push(o); dirty(); commit(); } else requestRender(); break; }
      case "lasso": {
        const pts = g.pts; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
        if (Math.max(x1 - x0, y1 - y0) < 14 / view.s) { const o = topAt(p.x, p.y, 16 / view.s); selectObjs(o ? [o] : []); }
        else selectObjs(page().objs.filter((o) => { const sp = samplePts(o), need = o.t === "g" || g.rect ? 1 : Math.ceil(sp.length * 0.6); let n = 0; for (const [x, y] of sp) if (inPoly(x, y, pts)) n++; return n >= need; }));
        requestRender(); break;
      }
      case "pan": canvas.style.cursor = cursorFor(tool); save(); emit("state"); break;
      case "gmove": live.delete(g.o); canvas.style.cursor = "grab"; dirty(); commit(); emit("graphEdit", g.o); break;
      case "move": case "scale": case "endpt": case "rotate":
        live.clear(); dirty(); emit("selection"); if (g.kind !== "move" || g.moved) commit(); else if (sel.length === 1) setActive(sel[0].t === "g" ? sel[0] : null);
        break;
      case "gpan": {
        live.delete(g.o);
        if (!g.moved) { const lb = G.graphLabelAt(g.o, p.x - g.o.x, p.y - g.o.y); label = lb; }
        else commit();
        dirty(); emit("graphEdit", g.o); break;
      }
      case "gtan": live.delete(g.o); dirty(); commit(); emit("graphEdit", g.o); break;
    }
  }
  function onWheel(e) {
    const p = toPage(e), o = graphAt(p.x, p.y);
    if (!o || e.ctrlKey || e.metaKey) {
      if (!virtual) return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect(), f = e.ctrlKey || e.metaKey ? Math.exp(-e.deltaY * 0.01) : e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const s2 = Math.max(baseS * 0.25, Math.min(baseS * 8, view.s * f));
      setView(s2, e.clientX - r.left - p.x * s2, e.clientY - r.top - p.y * s2); dirty(); emit("selection");
      clearTimeout(onWheel.t2); onWheel.t2 = setTimeout(() => { save(); emit("state"); }, 300);
      return;
    }
    e.preventDefault();
    G.zoomGraph(o, p.x - o.x, p.y - o.y, e.deltaY < 0 ? 1.12 : 1 / 1.12); label = null; setActive(o); dirty();
    clearTimeout(onWheel.t); onWheel.t = setTimeout(() => { commit(); emit("graphEdit", o); }, 400);
  }
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", () => { if (hover) { hover = null; requestRender(); } });
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.style.touchAction = "none";

  /* ---------- keyboard (computer) ---------- */
  function onKey(e) {
    const t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.tagName === "MATH-FIELD" || t.isContentEditable);
    if (typing || opts.keys === false) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k === "y") { e.preventDefault(); redo(); }
    else if (mod && k === "c" && sel.length) { e.preventDefault(); api.copy(); }
    else if (mod && k === "v" && clip) { e.preventDefault(); api.paste(); }
    else if (mod && k === "d" && sel.length) { e.preventDefault(); api.duplicate(); }
    else if ((k === "delete" || k === "backspace") && sel.length) { e.preventDefault(); api.deleteSel(); }
  }
  if (opts.keys !== false) document.addEventListener("keydown", onKey);
  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas.parentElement || canvas);
  window.addEventListener("resize", resize);
  const mo = new MutationObserver(() => dirty());
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-theme", "data-palette"] });

  /* ---------- public API ---------- */
  const state = () => ({ tool, color, size: sizeIdx, grid: { ...grid }, opaque, page: doc.cur, pages: doc.pages.length, canUndo: hi > 0, canRedo: hi < hist.length - 1, hasClip: !!clip, selCount: sel.length, pw: PW, ph: PH, zoom: Math.round((view.s / baseS) * 100), palm: palmOn(), palmMode, penSeen });
  const api = {
    state, tools,
    get active() { return active; }, get label() { return label; },
    setTool(t) {
      if (!tools.includes(t)) return;
      tool = t; if (t !== "lasso" && t !== "select") { sel = []; emit("selection"); } label = null;
      canvas.style.cursor = cursorFor(t); dirty();
      save(); requestRender(); emit("state");
    },
    setColor(c) { color = c; if (sel.length && isSel()) { sel.forEach((o) => { if (o.t !== "g") o.c = c; }); dirty(); commit(); } save(); emit("state"); },
    setSize(i) { sizeIdx = i; save(); emit("state"); },
    setGrid(patch) { Object.assign(grid, patch); dirty(); save(); emit("state"); },
    setOpaque(on) { opaque = !!on; dirty(); emit("state"); },
    undo, redo, resize,
    commit, changed(o, { commit: c = false } = {}) { dirty(); if (c) commit(); else save(); },
    redraw: dirty,
    resetView() { pans[doc.cur] = newPan(); applyPan(); baseDirty = true; dirty(); save(); emit("selection"); emit("state"); },
    setPalm(m) { palmMode = m; try { localStorage.setItem(palmKey, m); } catch (e) {} emit("state"); },
    addPage() { doc.pages.splice(doc.cur + 1, 0, { objs: [] }); pans.splice(doc.cur + 1, 0, newPan()); doc.cur++; applyPan(); selectObjs([]); dirty(); commit(); },
    goPage(i) { if (i < 0 || i >= doc.pages.length || i === doc.cur) return; doc.cur = i; sel = []; live.clear(); label = null; applyPan(); selectObjs([]); dirty(); save(); emit("state"); },
    deletePage() { if (doc.pages.length === 1) { page().objs = []; } else { doc.pages.splice(doc.cur, 1); pans.splice(doc.cur, 1); doc.cur = Math.min(doc.cur, doc.pages.length - 1); applyPan(); } selectObjs([]); dirty(); commit(); },
    clearPage() { page().objs = []; selectObjs([]); dirty(); commit(); },
    copy() { if (!sel.length) return; clip = JSON.parse(JSON.stringify(sel, G.replacer)); emit("state"); },
    paste() {
      if (!clip) return;
      const objs = JSON.parse(JSON.stringify(clip)); objs.forEach((o) => moveObj(o, 40, 40)); clip.forEach((o) => moveObj(o, 40, 40));
      page().objs.push(...objs); if (!isSel()) tool = "select"; canvas.style.cursor = "default"; selectObjs(objs); emit("state"); dirty(); commit();
    },
    duplicate() { api.copy(); api.paste(); },
    deleteSel() { if (!sel.length) return; const s = new Set(sel); page().objs = page().objs.filter((o) => !s.has(o)); selectObjs([]); dirty(); commit(); },
    selBoxCss() { const b = selBox(); if (!b || !isSel()) return null; return { x: view.ox + b.x0 * view.s, y: view.oy + b.y0 * view.s, w: (b.x1 - b.x0) * view.s, h: (b.y1 - b.y0) * view.s, types: sel.map((o) => o.t) }; },
    closeGraph() { setActive(null); requestRender(); },
    setLive(o, on) { if (on) live.add(o); else live.delete(o); dirty(); },
    removeObj(o) { page().objs = page().objs.filter((x) => x !== o); sel = sel.filter((x) => x !== o); if (active === o) setActive(null); dirty(); commit(); emit("selection"); },
    getDoc() { return JSON.parse(JSON.stringify({ pages: doc.pages, cur: doc.cur }, G.replacer)); },
    loadDoc(d) { doc = { pages: d.pages && d.pages.length ? d.pages : [{ objs: [] }], cur: d.cur || 0 }; pans.length = 0; applyPan(); sel = []; live.clear(); active = null; label = null; hist.length = 0; hi = -1; dirty(); commit(); emit("selection"); emit("graph", null); },
    async exportPdf({ light = true } = {}) {
      const t = light ? EXPORT_THEME : th(), out = [];
      for (const pg of doc.pages) {
        const r = contentRect(pg), rw = r.x1 - r.x0, outW = Math.min(2880, Math.max(1920, Math.round(rw))), sc = outW / rw;
        const c = document.createElement("canvas"); c.width = outW; c.height = Math.round((r.y1 - r.y0) * sc);
        const ctx = c.getContext("2d"); ctx.setTransform(sc, 0, 0, sc, -r.x0 * sc, -r.y0 * sc);
        paintPage(ctx, pg, t, { rect: r, grid, ev: { th: t } });
        out.push(await canvasToPdfPage(c));
      }
      return buildPdf(out, { title: "Ardesia" });
    },
    destroy() { destroyed = true; ro.disconnect(); mo.disconnect(); window.removeEventListener("resize", resize); document.removeEventListener("keydown", onKey); },
  };

  /* load saved board */
  if (opts.storageKey) {
    try {
      const d = JSON.parse(localStorage.getItem(opts.storageKey) || "null");
      if (d && Array.isArray(d.pages) && d.pages.length) {
        doc = { pages: d.pages, cur: Math.min(d.cur || 0, d.pages.length - 1) };
        if (Array.isArray(d.pans)) d.pans.forEach((q, i) => { pans[i] = { x: +q.x || 0, y: +q.y || 0, z: Math.max(0.25, Math.min(8, +q.z || 1)) }; });
        if (d.grid && ["grid", "dots", "lines", "none"].includes(d.grid.kind)) grid = { kind: d.grid.kind, size: Math.max(16, Math.min(160, d.grid.size || 48)), snap: d.grid.snap !== false };
        if (INK_NAMES.includes(d.color)) color = d.color;
        if ([0, 1, 2].includes(d.size)) sizeIdx = d.size;
        if (tools.includes(d.tool) && d.tool !== "graph") tool = d.tool;
      }
    } catch (e) {}
  }
  canvas.style.cursor = cursorFor(tool);
  resize(); commit();
  return api;
}
