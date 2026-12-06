/* Ardesia: graph object (cartesian plane + functions) drawn on the board with the engine of Ipazia.
   A graph is a plain object { t:"g", x, y, w, h, view:{cx,cy,s}, fns:[{src,vis,ci}], params, tans, deg, poi, asym }.
   Fields that start with "_" are caches and are never saved. */
import {
  parseExpr, compile, zeros, extrema, intersections, verticalAsymptotes, horizontalAsymptotes,
  derivativeAt, lineEquation, niceStep, niceNumber, fmtValue, GraphError,
} from "./graph-engine.js";

const finite = Number.isFinite;
const minus = (s) => String(s).replace("-", "−");

export function newGraph(cx, cy, w = 1040, h = 660) {
  return {
    t: "g", x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h,
    view: { cx: 0, cy: 0, s: w / 20 }, fns: [], params: {}, tans: {}, deg: false, poi: true, asym: true,
  };
}
export const resetGraphView = (o) => { o.view = { cx: 0, cy: 0, s: o.w / 20 }; };

/* ---------- functions and parameters ---------- */
export function ensureCompiled(o) {
  const key = (o.deg ? "d" : "r") + "|" + o.fns.map((f) => f.src).join("\u0001");
  if (o._ck === key) return;
  o._ck = key;
  const used = new Set();
  o._trig = false;
  for (const fn of o.fns) {
    fn._f = null; fn._err = "";
    if (!fn.src || !fn.src.trim()) continue;
    try {
      const { ast, params } = parseExpr(fn.src);
      fn._f = compile(ast, { deg: !!o.deg });
      for (const p of params) used.add(p);
      if (/\\(sin|cos|tan)/.test(fn.src)) o._trig = true;
    } catch (e) { fn._err = e instanceof GraphError ? e.message : "Check the expression"; }
  }
  for (const p of used) if (!o.params[p]) o.params[p] = { v: 1, min: -5, max: 5 };
  o._used = used;
}
export const usedParams = (o) => { ensureCompiled(o); return [...o._used].filter((p) => o.fns.some((f) => f.vis && f._f)).sort(); };
export function setParam(o, name, v) {
  const p = o.params[name] || (o.params[name] = { v: 1, min: -5, max: 5 });
  if (Math.abs(v) > Math.max(Math.abs(p.min), Math.abs(p.max))) { const r = Math.pow(10, Math.ceil(Math.log10(Math.abs(v) * 1.2))); p.min = -r; p.max = r; }
  p.v = v;
}
const Pvals = (o) => { const P = {}; for (const k in o.params) P[k] = o.params[k].v; return P; };
const bound = (o, fn) => { const P = Pvals(o); return (x) => fn._f(x, P); };
export const liveFns = (o) => { ensureCompiled(o); return o.fns.map((fn, i) => ({ fn, i })).filter(({ fn }) => fn._f && fn.vis); };
export const curveColor = (th, fn, i) => th.curves[(fn.ci != null ? fn.ci : i) % th.curves.length];

/* ---------- geometry ---------- */
const toPx = (o, x) => o.w / 2 + (x - o.view.cx) * o.view.s;
const toPy = (o, y) => o.h / 2 - (y - o.view.cy) * o.view.s;
const toX = (o, px) => o.view.cx + (px - o.w / 2) / o.view.s;
const toY = (o, py) => o.view.cy - (py - o.h / 2) / o.view.s;
export const graphHit = (o, X, Y) => X >= o.x && X <= o.x + o.w && Y >= o.y && Y <= o.y + o.h;
export function panGraph(o, dx, dy) { o.view.cx -= dx / o.view.s; o.view.cy += dy / o.view.s; }
export function zoomGraph(o, lx, ly, f) {
  const x = toX(o, lx), y = toY(o, ly);
  o.view.s = Math.max(2, Math.min(8000, o.view.s * f));
  o.view.cx = x - (lx - o.w / 2) / o.view.s;
  o.view.cy = y + (ly - o.h / 2) / o.view.s;
}
export function scaleGraph(o, k, ax, ay) {
  o.x = ax + (o.x - ax) * k; o.y = ay + (o.y - ay) * k; o.w *= k; o.h *= k; o.view.s *= k;
}
export const xAt = (o, lx) => toX(o, lx);
export const replacer = (k, v) => (k[0] === "_" ? undefined : v);

/* ---------- analysis (cached) ---------- */
export function analyse(o) {
  ensureCompiled(o);
  const v = o.view;
  const key = [v.cx.toFixed(5), v.cy.toFixed(5), v.s.toFixed(4), o.w | 0, o.h | 0, o._ck, o.fns.map((f) => (f.vis ? 1 : 0)).join(""), JSON.stringify(Pvals(o))].join("|");
  if (o._ak === key) return o._an;
  const xmin = toX(o, 0), xmax = toX(o, o.w), ySpan = o.h / v.s;
  const pois = [], av = [], ah = [];
  const live = liveFns(o);
  if (o.poi) {
    for (const { fn, i } of live) {
      const g = bound(o, fn);
      const z = zeros(g, xmin, xmax); if (z.length <= 40) for (const x of z) pois.push({ kind: "zero", x, y: 0, i });
      for (const e of extrema(g, xmin, xmax, ySpan).slice(0, 40)) pois.push({ kind: e.kind, x: e.x, y: e.y, i });
      if (xmin < 0 && xmax > 0) {
        const y0 = g(0);
        if (finite(y0) && !pois.some((p) => p.i === i && Math.abs(p.x) < 1e-7)) pois.push({ kind: "yint", x: 0, y: y0, i });
      }
    }
    let n = 0;
    for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) {
      const pts = intersections(bound(o, live[a].fn), bound(o, live[b].fn), xmin, xmax);
      if (pts.length > 40) continue;
      for (const p of pts) if (n++ < 40) pois.push({ kind: "cross", x: p.x, y: p.y, i: live[a].i });
    }
  }
  if (o.asym) {
    const add = (arr, val, tol) => { if (!arr.some((u) => Math.abs(u - val) < tol)) arr.push(val); };
    for (const { fn } of live) {
      const g = bound(o, fn);
      for (const x of verticalAsymptotes(g, xmin, xmax, ySpan)) add(av, x, (xmax - xmin) * 1e-4);
      for (const y of horizontalAsymptotes(g)) add(ah, y, ySpan * 1e-4);
    }
  }
  o._ak = key; o._an = { pois: pois.slice(0, 80), v: av.slice(0, 16), h: ah.slice(0, 4) };
  return o._an;
}

/* ---------- tangent ---------- */
export function tangentInfo(o, i) {
  const fn = o.fns[i]; ensureCompiled(o);
  if (!fn || !fn._f || o.tans[i] == null) return null;
  const g = bound(o, fn), x0 = o.tans[i], d = derivativeAt(g, x0);
  return { x0, d, eq: d.kind === "ok" ? lineEquation(d.m, x0, d.y) : d.kind === "vertical" ? "x = " + niceNumber(x0) : "", g };
}
export function setTangent(o, i, on) {
  ensureCompiled(o);
  if (!on) { delete o.tans[i]; return; }
  const fn = o.fns[i], g = fn && fn._f ? bound(o, fn) : null;
  const xs = [0.1, 0, -0.1, 0.2, -0.2, 0.3].map((t) => toX(o, o.w / 2 + t * o.w));
  o.tans[i] = (g && xs.find((x) => finite(g(x)) && Math.abs(toPy(o, g(x)) - o.h / 2) < o.h / 2 - 30)) ?? xs[0];
  const k = niceStep(o.w / o.view.s, 8) / 20;
  o.tans[i] = Math.round(o.tans[i] / k) * k;
}
export function snapTangentX(o, i, x) {
  const fn = o.fns[i]; ensureCompiled(o);
  const k = niceStep(o.w / o.view.s, 8) / 20;
  let best = Math.round(x / k) * k;
  if (fn && fn._f) {                                   // stick to maxima / minima (m = 0) within 10 px
    const g = bound(o, fn);
    for (const e of extrema(g, toX(o, 0), toX(o, o.w), o.h / o.view.s)) if (Math.abs(e.x - x) * o.view.s < 10) { best = e.x; break; }
  }
  return best;
}
/* index of the tangent whose handle is within tol (page units) of local point (lx, ly), or -1 */
export function graphTangentAt(o, lx, ly, tol = 40) {
  ensureCompiled(o);
  let best = -1, bd = tol;
  for (const k in o.tans) {
    const i = +k, fn = o.fns[i]; if (!fn || !fn._f || !fn.vis) continue;
    const y = fn._f(o.tans[i], Pvals(o)); if (!finite(y)) continue;
    const d = Math.hypot(toPx(o, o.tans[i]) - lx, toPy(o, y) - ly);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
/* label for a tap: nearest notable point, else the nearest curve point at that x */
export function graphLabelAt(o, lx, ly) {
  ensureCompiled(o);
  const an = analyse(o);
  let best = null, bd = 44;
  for (const p of an.pois) { const d = Math.hypot(toPx(o, p.x) - lx, toPy(o, p.y) - ly); if (d < bd) { bd = d; best = { x: p.x, y: p.y, i: p.i }; } }
  if (!best) {
    const x = toX(o, lx);
    for (const { fn, i } of liveFns(o)) { const y = bound(o, fn)(x); if (!finite(y)) continue; const d = Math.abs(toPy(o, y) - ly); if (d < bd) { bd = d; best = { x, y, i }; } }
  }
  return best;
}

/* ---------- drawing ---------- */
function xTicks(o, xmin, xmax) {
  const span = xmax - xmin, out = [];
  if (o._trig && !o.deg && span <= 44) {
    const want = span / 9, units = [Math.PI / 4, Math.PI / 2, Math.PI, 2 * Math.PI];
    const step = units.find((u) => u >= want) || units[3];
    for (let k = Math.ceil(xmin / step - 1e-9); k * step <= xmax + 1e-9; k++) out.push({ v: k * step, label: k === 0 ? "0" : minus(niceNumber(k * step)) });
    return { step, ticks: out };
  }
  const step = niceStep(span, 8), dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  for (let k = Math.ceil(xmin / step - 1e-9); k * step <= xmax + 1e-9; k++) { const v = Math.abs(k * step) < step * 1e-9 ? 0 : k * step; out.push({ v, label: minus(Number(v.toFixed(Math.min(dec, 8))).toString()) }); }
  return { step, ticks: out };
}
const halo = (ctx, text, x, y, bg, fs) => { ctx.lineWidth = fs * 0.28; ctx.strokeStyle = bg; ctx.lineJoin = "round"; ctx.strokeText(text, x, y); ctx.fillText(text, x, y); };

/* ev: { th, label, live } — label = {x,y,i,text?} for the tapped point, live = true while panning (markers hidden) */
export function drawGraph(ctx, o, th, ev = {}) {
  ensureCompiled(o);
  const { w, h } = o, v = o.view, fs = 22;
  ctx.save();
  ctx.translate(o.x, o.y);
  const r = 22;
  ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h - r); ctx.quadraticCurveTo(w, h, w - r, h); ctx.lineTo(0, h); ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0); ctx.closePath();
  ctx.fillStyle = th.plot; ctx.fill();
  ctx.save(); ctx.clip();
  const xmin = toX(o, 0), xmax = toX(o, w), ymin = toY(o, h), ymax = toY(o, 0);
  /* grid */
  const xt = xTicks(o, xmin, xmax), ys = niceStep(ymax - ymin, 6);
  ctx.lineWidth = 1.5; ctx.strokeStyle = th.grid;
  ctx.beginPath();
  for (const t of xt.ticks) { const px = Math.round(toPx(o, t.v)) + 0.5; ctx.moveTo(px, 0); ctx.lineTo(px, h); }
  for (let k = Math.ceil(ymin / ys - 1e-9); k * ys <= ymax + 1e-9; k++) { const py = Math.round(toPy(o, k * ys)) + 0.5; ctx.moveTo(0, py); ctx.lineTo(w, py); }
  ctx.stroke();
  /* axes */
  const ax = toPx(o, 0), ay = toPy(o, 0);
  ctx.lineWidth = 3; ctx.strokeStyle = th.axis;
  ctx.beginPath();
  if (ay >= 0 && ay <= h) { ctx.moveTo(0, ay); ctx.lineTo(w, ay); }
  if (ax >= 0 && ax <= w) { ctx.moveTo(ax, 0); ctx.lineTo(ax, h); }
  ctx.stroke();
  /* tick labels */
  ctx.font = `${fs}px Roboto, system-ui, sans-serif`; ctx.fillStyle = th.text;
  const lyx = Math.max(fs + 8, Math.min(h - 8, ay + fs + 8));
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  for (const t of xt.ticks) { const tp = toPx(o, t.v); if (tp < 26 || tp > w - 26) continue; if (t.v === 0 && ax >= 0 && ax <= w && ay >= 0 && ay <= h) continue; halo(ctx, t.label, toPx(o, t.v), lyx, th.plot, fs); }
  ctx.textAlign = ax < 70 ? "left" : "right";
  const lx = ax < 70 ? Math.max(8, ax + 8) : Math.min(w - 8, ax - 8);
  for (let k = Math.ceil(ymin / ys - 1e-9); k * ys <= ymax + 1e-9; k++) {
    if (k === 0) continue;
    const dec = Math.max(0, -Math.floor(Math.log10(ys) + 1e-9));
    halo(ctx, minus(Number((k * ys).toFixed(Math.min(dec, 8))).toString()), lx, toPy(o, k * ys) + fs * 0.35, th.plot, fs);
  }
  /* asymptotes + curves */
  const an = !ev.live ? analyse(o) : o._an;
  if (an && o.asym) {
    ctx.save(); ctx.strokeStyle = th.asym; ctx.lineWidth = 3; ctx.setLineDash([14, 10]); ctx.beginPath();
    for (const x of an.v) { const px = toPx(o, x); ctx.moveTo(px, 0); ctx.lineTo(px, h); }
    for (const y of an.h) { const py = toPy(o, y); ctx.moveTo(0, py); ctx.lineTo(w, py); }
    ctx.stroke(); ctx.restore();
  }
  ctx.lineWidth = 4.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
  const P = Pvals(o);
  for (const { fn, i } of liveFns(o)) {
    ctx.strokeStyle = curveColor(th, fn, i); ctx.beginPath();
    let pen = false, prev = 0;
    for (let px = -2; px <= w + 2; px += 2) {
      const y = fn._f(toX(o, px), P), py0 = finite(y) ? toPy(o, y) : NaN;
      if (!finite(py0)) { pen = false; continue; }
      const py = Math.max(-1e6, Math.min(1e6, py0));
      if (pen && Math.abs(py - prev) > h * 1.5 && (py - h / 2) * (prev - h / 2) < 0) pen = false;
      if (pen) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      pen = true; prev = py;
    }
    ctx.stroke();
  }
  /* tangents */
  for (const k in o.tans) {
    const i = +k, info = tangentInfo(o, i); if (!info) continue;
    const col = curveColor(th, o.fns[i], i), px = toPx(o, info.x0), py = toPy(o, info.d.y);
    if (!o.fns[i].vis) continue;
    ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.beginPath();
    if (info.d.kind === "ok") { const m = info.d.m; ctx.moveTo(-10, py + (px + 10) * m); ctx.lineTo(w + 10, py - (w + 10 - px) * m); }
    else if (info.d.kind === "vertical") { ctx.moveTo(px, 0); ctx.lineTo(px, h); }
    ctx.stroke();
    ctx.fillStyle = col; ctx.strokeStyle = th.plot; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(px, py, 12, 0, 7); ctx.stroke(); ctx.fill();
    ctx.beginPath(); ctx.arc(px, py, 20, 0, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.stroke();
    ctx.font = `${fs}px Roboto, system-ui, sans-serif`; ctx.fillStyle = col; ctx.textAlign = "left";
    const t = info.d.kind === "ok" ? "m = " + minus(niceNumber(info.d.m)) : info.d.kind === "corner" ? "not differentiable" : info.d.kind === "vertical" ? "vertical" : "";
    if (t) halo(ctx, t, Math.min(w - 150, px + 26), Math.max(fs + 6, py - 20), th.plot, fs);
  }
  /* notable points + tapped label */
  if (an && !ev.live) {
    const small = an.pois.length > 14 ? 5 : 7.5;
    for (const p of an.pois) {
      const px = toPx(o, p.x), py = toPy(o, p.y); if (px < -10 || px > w + 10 || py < -10 || py > h + 10) continue;
      ctx.fillStyle = p.kind === "cross" ? th.fg : curveColor(th, o.fns[p.i], p.i); ctx.strokeStyle = th.plot; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(px, py, small, 0, 7); ctx.stroke(); ctx.fill();
    }
  }
  if (ev.label) {
    const L = ev.label, px = toPx(o, L.x), py = toPy(o, L.y), col = curveColor(th, o.fns[L.i] || {}, L.i || 0);
    ctx.fillStyle = col; ctx.strokeStyle = th.plot; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(px, py, 10, 0, 7); ctx.stroke(); ctx.fill();
    const text = "(" + minus(niceNumber(L.x)) + ", " + minus(niceNumber(L.y)) + ")";
    ctx.font = `600 ${fs}px Roboto, system-ui, sans-serif`; ctx.textAlign = "center";
    const tw = ctx.measureText(text).width + 24, bx = Math.max(6, Math.min(w - tw - 6, px - tw / 2)), by = py - 62 < 6 ? py + 22 : py - 62;
    ctx.fillStyle = th.card; ctx.strokeStyle = col; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.rect(bx, by, tw, 40); ctx.fill(); ctx.stroke();
    ctx.fillStyle = th.fg; ctx.textBaseline = "middle"; ctx.fillText(text, bx + tw / 2, by + 21); ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
  ctx.strokeStyle = th.axis; ctx.lineWidth = 3;                      // frame
  ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h - r); ctx.quadraticCurveTo(w, h, w - r, h); ctx.lineTo(0, h); ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0); ctx.closePath(); ctx.stroke();
  ctx.restore();
}
export { fmtValue };
