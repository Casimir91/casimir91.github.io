/* Ardesia page: tool rail, bottom bar, graph panel. The drawing itself is in ardesia-core.js. */
import { createBoard, INK_NAMES, cssTheme, SHAPES, shapeLines } from "./ardesia-core.js";
import * as G from "./ardesia-graph.js";

const $ = (id) => document.getElementById(id);
const coarse = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
let board = null;

/* ---------- icons ---------- */
const S = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TOOLS = [
  { id: "select", label: "Arrow: select, move, rotate, delete", icon: S('<path d="M6 3l12 9-5.2 1 3 6-2.4 1.1-3-6L6 18z" fill="currentColor" fill-opacity=".15"/>') },
  { id: "hand", label: "Hand: drag the board (or a graph)", icon: S('<path d="M8 12V6.5a1.5 1.5 0 013 0V11"/><path d="M11 10.5V4.5a1.5 1.5 0 013 0V11"/><path d="M14 10.5V6a1.5 1.5 0 013 0v7"/><path d="M8 12.5L6.6 11a1.6 1.6 0 00-2.3 2.2L8 18.5A5 5 0 0012 21h1.5a4.5 4.5 0 004.5-4.5V13"/>') },
  { id: "pen", label: "Pen", icon: S('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z"/><path d="M14.5 6.5l3 3"/>') },
  { id: "hl", label: "Highlighter", icon: S('<path d="M9 14l7-9 4 3-7 9z"/><path d="M9 14l-2 4 4-1"/><path d="M4 21h8" stroke-width="3" opacity=".45"/>') },
  { id: "eraser", label: "Eraser (removes only what it touches)", icon: S('<path d="M9 20h11"/><path d="M5 15l8-9 6 5-6 7H8z"/><path d="M9.5 10.5l6 5"/>') },
  { id: "lasso", label: "Lasso: circle to select, move, resize, copy", icon: S('<path d="M12 4c5 0 8 2 8 5s-3 5-8 5c-1 0-2 0-3-.3"/><path d="M12 4C7 4 4 6 4 9c0 2 1.3 3.6 3.4 4.5"/><path d="M9 14c-.5 2-1 3.6 1.5 5 1.4.8 2.5.3 2.5-1"/>') },
  { id: "vector", label: "Vector (thick arrow)", icon: S('<path d="M4 20L17 7" stroke-width="3.4"/><path d="M12 5h8v8z" fill="currentColor" stroke-width="1.2"/>') },
  { id: "line", label: "Line: drag from one end to the other (dashed or dotted too)", icon: S('<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.5" fill="currentColor"/><circle cx="19" cy="5" r="1.5" fill="currentColor"/>') },
  { id: "shape", label: "Shapes: 2D figures and 3D solids", icon: S('<rect x="3.5" y="11" width="9" height="9" rx="1"/><circle cx="16" cy="8.5" r="4.8"/>') },
  { id: "fill", label: "Bucket: colour a closed area", icon: S('<path d="M5.5 12.5l6.2-6.2 6.2 6.2-5.6 5.6a2 2 0 01-2.8 0z" fill="currentColor" fill-opacity=".15"/><path d="M11.7 6.3L9 3.6"/><path d="M19.8 15c.9 1.4 1.4 2.3 1.4 3a1.4 1.4 0 01-2.8 0c0-.7.5-1.6 1.4-3z" fill="currentColor"/>') },
  { id: "graph", label: "Graph: tap the page to place one", icon: S('<path d="M4 4v16h16"/><path d="M6 17c3 0 4-9 7-9s3 6 6 6"/>') },
  { id: "image", act: true, label: "Image: add a photo or a file, or take a picture with the camera", icon: S('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.7"/><path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4"/>') },
];

/* ---------- build the rail ---------- */
function buildRail() {
  const t = $("tools");
  for (const T of TOOLS) {
    const b = document.createElement("button"); b.type = "button"; b.title = T.label; b.setAttribute("aria-label", T.label); b.innerHTML = T.icon;
    if (T.act) { b.dataset.act = T.id; b.setAttribute("aria-expanded", "false"); b.addEventListener("click", (e) => { e.stopPropagation(); toggleImgMenu(); }); }
    else { b.dataset.tool = T.id; b.addEventListener("click", () => { closeImgMenu(); board.setTool(T.id); }); }
    t.appendChild(b);
  }
  const c = $("colors");
  for (const n of INK_NAMES) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.c = n; b.setAttribute("aria-label", "Colour " + n);
    b.innerHTML = `<i style="--sw:${n === "fg" ? "var(--fg)" : "var(--ink-" + n + ")"}"></i>`;
    b.addEventListener("click", () => board.setColor(n)); c.appendChild(b);
  }
  const dz = $("dashes");
  [["Solid", '<path d="M3 12h18"/>'], ["Dashed", '<path d="M2.5 12h5M10 12h4M16.5 12h5"/>'], ["Dotted", '<path d="M4 12h.01M9 12h.01M14 12h.01M19 12h.01" stroke-width="3.4"/>']].forEach(([n, d], i) => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.d = i; b.title = n + " line (line, vector, shapes)"; b.setAttribute("aria-label", n + " line");
    b.innerHTML = S(d); b.addEventListener("click", () => board.setDash(i)); dz.appendChild(b);
  });
  buildShapeBar();
  const z = $("sizes");
  [10, 16, 24].forEach((d, i) => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.s = i; b.setAttribute("aria-label", ["Thin", "Medium", "Thick"][i]);
    b.innerHTML = `<i style="width:${d}px;height:${d}px"></i>`; b.addEventListener("click", () => board.setSize(i)); z.appendChild(b);
  });
}

/* ---------- shapes ---------- */
function shapeIcon(k) {
  const ls = shapeLines(k, 17, 17).map((L) => {
    let d = ""; for (let i = 0; i < L.p.length; i += 2) d += (i ? "L" : "M") + (L.p[i] + 12).toFixed(2) + " " + (L.p[i + 1] + 12).toFixed(2);
    return `<path d="${d}${L.c ? "Z" : ""}"${L.h ? ' stroke-dasharray="1.6 1.8" opacity=".75"' : ""}/>`;
  }).join("");
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ls}</svg>`;
}
function buildShapeBar() {
  const bar = $("shapebar");
  for (const [g, tag] of [[2, "2D"], [3, "3D"]]) {
    const row = document.createElement("div"); row.className = "row"; row.innerHTML = `<span class="tag">${tag}</span>`;
    for (const S of SHAPES.filter((x) => x.g === g)) {
      const b = document.createElement("button"); b.type = "button"; b.dataset.k = S.k; b.title = S.n; b.setAttribute("aria-label", S.n); b.innerHTML = shapeIcon(S.k);
      b.addEventListener("click", () => board.setShape(S.k)); row.appendChild(b);
    }
    bar.appendChild(row);
  }
}

/* ---------- state → interface ---------- */
function paintState() {
  if (!board) return;
  const s = board.state();
  document.querySelectorAll("#tools button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tool === s.tool)));
  document.querySelectorAll("#colors button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c === s.color)));
  document.querySelectorAll("#sizes button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.s === s.size)));
  document.querySelectorAll("#dashes button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.d === s.dash)));
  $("shapebar").hidden = s.tool !== "shape";
  document.querySelectorAll("#shapebar button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === s.shape)));
  $("bUndo").disabled = !s.canUndo; $("bRedo").disabled = !s.canRedo;
  paintImgBar();
  $("bPrev").disabled = s.page === 0; $("bNext").disabled = s.page === s.pages - 1;
  $("pgLabel").textContent = s.page + 1 + " / " + s.pages;
  document.querySelectorAll("#gKind button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === s.grid.kind)));
  $("gSize").value = s.grid.size; $("gSizeOut").textContent = s.grid.size; $("gSnap").checked = s.grid.snap;
  $("bZoom").textContent = "⤢ " + s.zoom + "%"; $("pPalm").value = s.palmMode;
  $("hint").textContent = (s.palm ? "Pen mode · " : "") + ({
    pen: "Pen", hl: "Highlighter", eraser: "Eraser: rub out only the part you touch; size = button below", select: "Arrow: tap or drag a box to select; drag to move; ⟳ handle rotates", hand: "Hand: drag to move the board, or drag a graph to move it", lasso: "Lasso: circle objects to select them, or tap one",
    vector: "Vector: drag from the tail to the tip (solid, dashed or dotted: buttons on the left)", line: "Line: drag from one end to the other (solid, dashed or dotted: buttons on the left)",
    shape: "Shapes: pick one, then drag on the board (a tap puts a standard size). Hidden edges of solids are dashed. Shift keeps the proportions",
    fill: "Bucket: tap inside a closed outline to colour it (gaps up to about 6 px are tolerated). The colour stays behind the lines; select it with the arrow to move or delete it", graph: "Graph: tap an empty spot to place one; drag to move the view",
  })[s.tool];
}
function placeSelBar() {
  if (!board) return;
  const b = board.selBoxCss(), bar = $("selbar");
  bar.hidden = !b;
  if (!b) return;
  const wrap = $("wrap"), W = wrap.clientWidth, H = wrap.clientHeight, bw = bar.offsetWidth || 300, bh = bar.offsetHeight || 50;
  const lift = b.types.includes("g") || (b.types.length === 1 && b.types[0] === "v") ? 18 : 78;   // leave room for the rotation handle
  let x = Math.max(6, Math.min(W - bw - 6, b.x + b.w / 2 - bw / 2)), y = b.y - bh - lift;
  if (y < 6) { const below = b.y + b.h + 18; y = below + bh <= H - 6 ? below : 6; }          // below the object if it fits, else on top of the window
  bar.style.left = x + "px"; bar.style.top = y + "px";
}
function toast(msg, ms = 4200) {
  const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}

/* ---------- bottom bar ---------- */
function buildBar() {
  $("bUndo").onclick = () => board.undo(); $("bRedo").onclick = () => board.redo();
  $("bPrev").onclick = () => board.goPage(board.state().page - 1); $("bNext").onclick = () => board.goPage(board.state().page + 1);
  $("bAdd").onclick = () => board.addPage();
  $("bPaste").onclick = pasteAny;
  $("sCopy").onclick = () => { board.copy(); toast("Copied. Press Paste, on this page or another."); };
  $("sDup").onclick = () => board.duplicate(); $("sDel").onclick = () => board.deleteSel();
  const pops = [["bGrid", "popGrid"], ["bMore", "popMore"]];
  const closeAll = () => pops.forEach(([b, p]) => { $(p).hidden = true; $(b).setAttribute("aria-expanded", "false"); });
  for (const [b, p] of pops) $(b).onclick = (e) => { e.stopPropagation(); const open = $(p).hidden; closeAll(); $(p).hidden = !open; $(b).setAttribute("aria-expanded", String(open)); };
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".pop") && !e.target.closest("#bGrid,#bMore")) closeAll(); });
  $("gKind").addEventListener("click", (e) => { const k = e.target.closest("button"); if (k) board.setGrid({ kind: k.dataset.k }); });
  $("gSize").oninput = (e) => board.setGrid({ size: +e.target.value });
  $("gSnap").onchange = (e) => board.setGrid({ snap: e.target.checked });
  $("mClear").onclick = () => { closeAll(); board.clearPage(); };
  $("mDelPage").onclick = () => { closeAll(); board.deletePage(); };
  $("bPdf").onclick = () => { paintPdfDlg(); $("pdfDlg").showModal(); };
  buildPdfDlg();
  $("bZoom").onclick = () => board.resetView();
  $("pPalm").onchange = (e) => board.setPalm(e.target.value);
  try { if (navigator.canShare && navigator.canShare({ files: [new File(["%PDF"], "a.pdf", { type: "application/pdf" })] })) $("pdfShare").hidden = false; } catch (e) {}
}
/* ---------- PDF dialog ---------- */
const PDF_KEY = "ardesia-pdf-opts";
const pdfOpts = (() => {
  const d = { format: "16:9", orient: "landscape", pages: "all", range: "", per: 1, colors: store.get("ardesia-pdf-light") === "0" ? "screen" : "paper", grid: "board" };
  try { Object.assign(d, JSON.parse(store.get(PDF_KEY) || "{}")); } catch (e) {}
  return d;
})();
let prevT = 0;
function buildPdfDlg() {
  $("pdfDlg").querySelectorAll("[data-opt]").forEach((g) => g.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    pdfOpts[g.dataset.opt] = g.dataset.opt === "per" ? +b.dataset.v : b.dataset.v;
    store.set(PDF_KEY, JSON.stringify(pdfOpts)); paintPdfDlg();
    if (g.dataset.opt === "pages" && b.dataset.v === "range") $("pdfRange").focus();
  }));
  $("pdfRange").oninput = (e) => { pdfOpts.range = e.target.value; store.set(PDF_KEY, JSON.stringify(pdfOpts)); paintPdfDlg(true); };
  $("pdfCancel").onclick = () => $("pdfDlg").close();
  $("pdfGo").onclick = () => exportPdf(false);
  $("pdfShare").onclick = () => exportPdf(true);
}
function paintPdfDlg(keepFocus) {
  const o = pdfOpts, fixed = o.format !== "16:9";
  $("pdfDlg").querySelectorAll("[data-opt]").forEach((g) => g.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(String(o[g.dataset.opt]) === b.dataset.v))));
  $("oOrient").hidden = !fixed; $("oPer").hidden = !fixed;
  $("pdfRange").hidden = o.pages !== "range"; if (!keepFocus) $("pdfRange").value = o.range;
  const pl = board.pdfPlan(o), info = $("pdfInfo");
  info.textContent = pl.error || `${pl.sheets} sheet${pl.sheets === 1 ? "" : "s"} · ${pl.idx.length} page${pl.idx.length === 1 ? "" : "s"} of the board`;
  info.classList.toggle("bad", !!pl.error);
  $("pdfGo").disabled = $("pdfShare").disabled = !!pl.error;
  clearTimeout(prevT); prevT = setTimeout(drawPrev, 80);
}
function drawPrev() {
  const cv = $("pdfPrev"), c = board.pdfPreview(pdfOpts, 320);
  if (!c) { cv.width = 1; cv.height = 1; return; }
  cv.width = c.width; cv.height = c.height; cv.getContext("2d").drawImage(c, 0, 0);
}
async function exportPdf(share) {
  const b = share ? $("pdfShare") : $("pdfGo"); b.disabled = true; const old = b.textContent; b.textContent = "…";
  try {
    const blob = await board.exportPdf({ ...pdfOpts });
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    const name = `ardesia-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.pdf`;
    if (share) {                                                  // Android share sheet: pick Drive and the folder there
      const file = new File([blob], name, { type: "application/pdf" });
      try { await navigator.share({ files: [file], title: name }); $("pdfDlg").close(); toast("Shared: " + name); }
      catch (e) { if (e && e.name !== "AbortError") { toast("Could not open the share sheet: " + (e.message || e) + ". Use Download instead."); $("pdfDlg").close(); } }
      b.disabled = false; b.textContent = old; return;
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    $("pdfDlg").close();
    toast(`${name} saved in Downloads (${Math.max(1, Math.round(blob.size / 1024))} KB)`);
  } catch (e) { console.error(e); toast("Could not make the PDF: " + (e.message || e)); $("pdfDlg").close(); }
  b.disabled = false; b.textContent = old;
}

/* ====================== graph panel ====================== */
let gObj = null, MF = null, rows = [], activeRow = null, kbOn = coarse, layer = 0, commitT = 0;
const anim = new Map();                                  // param name → { dir, t }
async function loadMathLive() {
  if (MF) return MF;
  const m = await import("./vendor/mathlive/mathlive.min.mjs");
  m.MathfieldElement.fontsDirectory = "vendor/mathlive/fonts"; m.MathfieldElement.soundsDirectory = null;
  return (MF = m.MathfieldElement);
}
const schedCommit = () => { clearTimeout(commitT); commitT = setTimeout(() => board.commit(), 700); };
const curveCss = (fn, i) => cssTheme().curves[(fn.ci != null ? fn.ci : i) % 6];
const touched = () => { board.changed(gObj); schedCommit(); };

async function showPanel(o) {
  if (o === gObj) { if (o) paintPanel(); return; }
  stopAnim(); gObj = o;
  if (!o) { $("gpanel").hidden = true; return; }
  if (!o.fns.length) o.fns.push({ src: "", vis: true, ci: 0 });
  $("gpanel").hidden = false;
  await loadMathLive();
  if (gObj !== o) return;
  buildRows(); paintPanel();
}
function buildRows() {
  const list = $("fnlist"); list.textContent = ""; rows = [];
  gObj.fns.forEach((fn, i) => list.appendChild(makeRow(fn, i)));
}
function makeRow(fn, i) {
  const el = document.createElement("div"); el.className = "fn";
  const vis = document.createElement("button"); vis.type = "button"; vis.className = "vis"; vis.title = "Show / hide"; vis.setAttribute("aria-label", "Show or hide the function");
  const nm = document.createElement("span"); nm.className = "nm";
  const mf = new MF(); mf.setAttribute("aria-label", "Function"); mf.setAttribute("placeholder", "\\text{write a function}");
  mf.addEventListener("mount", () => {
    mf.mathVirtualKeyboardPolicy = "manual"; mf.smartFence = true; mf.smartMode = false; mf.smartSuperscript = true;
    mf.inlineShortcuts = { ...mf.inlineShortcuts, log: "\\log", lg: "\\log" };
    if (fn.src) mf.setValue(fn.src);
  }, { once: true });
  const tg = document.createElement("button"); tg.type = "button"; tg.className = "ic"; tg.title = "Tangent line"; tg.setAttribute("aria-label", "Tangent line");
  tg.innerHTML = S('<path d="M3 19C9 19 13 12 21 5" opacity=".5"/><path d="M5 20L21 8"/><circle cx="13" cy="13.6" r="2.4" fill="currentColor"/>');
  const del = document.createElement("button"); del.type = "button"; del.className = "ic"; del.title = "Delete function"; del.setAttribute("aria-label", "Delete function"); del.textContent = "✕";
  const err = document.createElement("div"); err.className = "err"; err.hidden = true;
  const tan = document.createElement("div"); tan.className = "tan"; tan.hidden = true;
  el.append(vis, nm, mf, tg, del, err, tan);
  const row = { fn, el, vis, nm, mf, tg, err, tan };
  rows.push(row);
  vis.onclick = () => { fn.vis = !fn.vis; paintPanel(); board.changed(gObj, { commit: true }); };
  tg.onclick = () => { const i2 = gObj.fns.indexOf(fn); G.setTangent(gObj, i2, !(i2 in gObj.tans)); paintPanel(); board.changed(gObj, { commit: true }); };
  del.onclick = () => { const i2 = gObj.fns.indexOf(fn); gObj.fns.splice(i2, 1); const t = {}; for (const k in gObj.tans) { const kk = +k; if (kk < i2) t[kk] = gObj.tans[kk]; else if (kk > i2) t[kk - 1] = gObj.tans[kk]; } gObj.tans = t; if (!gObj.fns.length) gObj.fns.push({ src: "", vis: true, ci: 0 }); buildRows(); paintPanel(); board.changed(gObj, { commit: true }); };
  mf.addEventListener("focus", () => { activeRow = row; paintPanel(); try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} });
  mf.addEventListener("input", () => { fn.src = mf.value; paintPanel(); touched(); });
  mf.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addFn(); } });
  return el;
}
function addFn(src = "") {
  const used = new Set(gObj.fns.map((f) => f.ci)); let ci = 0; while (used.has(ci)) ci++;
  gObj.fns.push({ src, vis: true, ci }); buildRows(); paintPanel();
  const r = rows[rows.length - 1]; activeRow = r; if (!coarse) setTimeout(() => r.mf.focus({ preventScroll: true }), 0);
  if (src) r.mf.addEventListener("mount", () => r.mf.setValue(src), { once: true });
  board.changed(gObj, { commit: !!src });
}
function paintPanel() {
  if (!gObj) return;
  G.ensureCompiled(gObj);
  gObj.fns.forEach((fn, i) => {
    const r = rows[i]; if (!r) return;
    r.el.style.setProperty("--col", curveCss(fn, i)); r.el.classList.toggle("active", r === activeRow);
    r.vis.setAttribute("aria-pressed", String(fn.vis)); r.nm.textContent = ["f", "g", "h", "p", "q", "r"][i % 6] + "(x) =";
    r.tg.setAttribute("aria-pressed", String(i in gObj.tans));
    r.err.hidden = !(fn._err && fn.src.trim()); r.err.textContent = fn._err || "";
    const info = G.tangentInfo(gObj, i);
    r.tan.hidden = !info;
    if (info) r.tan.textContent = info.d.kind === "ok" ? `x₀ = ${fmt(info.x0)} · m = ${fmt(info.d.m)} · ${info.eq}` : info.d.kind === "corner" ? `x₀ = ${fmt(info.x0)} · not differentiable (corner)` : info.d.kind === "vertical" ? `x₀ = ${fmt(info.x0)} · vertical tangent` : "undefined here";
  });
  $("aRad").setAttribute("aria-pressed", String(!gObj.deg)); $("aDeg").setAttribute("aria-pressed", String(!!gObj.deg));
  $("oPoi").checked = !!gObj.poi; $("oAsym").checked = !!gObj.asym;
  const chips = $("chips"), empty = !gObj.fns.some((f) => f.src.trim());
  if (empty && !chips.childElementCount) {
    for (const [lab, src] of [["x²", "x^2"], ["sin x", "\\sin\\left(x\\right)"], ["1/x", "\\frac{1}{x}"], ["a·x²", "a x^2"], ["ln x", "\\ln\\left(x\\right)"], ["eˣ", "\\exponentialE^{x}"]]) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = lab;
      b.onclick = () => { const r = rows.find((q) => !q.fn.src.trim()) || rows[rows.length - 1]; r.fn.src = src; r.mf.setValue(src); paintPanel(); board.changed(gObj, { commit: true }); };
      chips.appendChild(b);
    }
  } else if (!empty) chips.textContent = "";
  paintParams(); paintKeys();
}
const fmt = (v) => String(+Number(v).toPrecision(4)).replace("-", "−");

/* parameters: slider + number + play */
function paintParams() {
  const names = G.usedParams(gObj), box = $("params"), key = names.join(",");
  if (box.dataset.key === key && box.dataset.o === String(board.active === gObj)) { names.forEach((n) => syncParam(n)); return; }
  box.dataset.key = key; box.textContent = "";
  for (const n of names) {
    const p = gObj.params[n], row = document.createElement("div"); row.className = "prm"; row.dataset.n = n;
    row.innerHTML = `<b>${n}</b><input type="range" step="any" aria-label="Parameter ${n}"><input type="number" step="any" inputmode="decimal" aria-label="Value of ${n}"><button type="button" aria-label="Animate ${n}" title="Animate">▶</button>`;
    const [rg, nb, pl] = [row.children[1], row.children[2], row.children[3]];
    const set = (v, live) => { if (!isFinite(v)) return; G.setParam(gObj, n, v); syncParam(n); board.setLive(gObj, live || anim.size > 0); board.redraw(); };
    rg.addEventListener("input", () => set(+rg.value, true));
    rg.addEventListener("change", () => { board.setLive(gObj, anim.size > 0); schedCommit(); paintPanel(); });
    nb.addEventListener("input", () => { set(+nb.value, true); });
    nb.addEventListener("change", () => { board.setLive(gObj, anim.size > 0); schedCommit(); });
    pl.addEventListener("click", () => toggleAnim(n));
    box.appendChild(row); syncParam(n);
  }
}
function syncParam(n) {
  const row = $("params").querySelector(`[data-n="${n}"]`); if (!row) return;
  const p = gObj.params[n], rg = row.children[1], nb = row.children[2];
  rg.min = p.min; rg.max = p.max; rg.value = p.v; if (document.activeElement !== nb) nb.value = +p.v.toFixed(3);
  row.children[3].textContent = anim.has(n) ? "❚❚" : "▶";
}
let animId = 0, lastT = 0;
function toggleAnim(n) {
  if (anim.has(n)) anim.delete(n); else anim.set(n, { dir: 1 });
  syncParam(n); board.setLive(gObj, anim.size > 0);
  if (anim.size && !animId) { lastT = performance.now(); animId = requestAnimationFrame(tick); }
  if (!anim.size) { cancelAnimationFrame(animId); animId = 0; board.redraw(); schedCommit(); }
}
function tick(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t; animId = 0;
  if (!gObj || !anim.size) return;
  for (const [n, a] of anim) {
    const p = gObj.params[n], span = p.max - p.min; let v = p.v + a.dir * span * dt / 4;
    if (v > p.max) { v = p.max; a.dir = -1; } else if (v < p.min) { v = p.min; a.dir = 1; }
    p.v = v; syncParam(n);
  }
  board.redraw(); animId = requestAnimationFrame(tick);
}
function stopAnim() { anim.clear(); cancelAnimationFrame(animId); animId = 0; if (gObj) board.setLive(gObj, false); }

/* panel buttons */
function buildPanel() {
  $("gClose").onclick = () => board.closeGraph();
  $("gDel").onclick = () => { if (gObj) board.removeObj(gObj); };
  $("gHome").onclick = () => { if (gObj) { G.resetGraphView(gObj); board.changed(gObj, { commit: true }); } };
  $("aRad").onclick = () => { gObj.deg = false; paintPanel(); board.changed(gObj, { commit: true }); };
  $("aDeg").onclick = () => { gObj.deg = true; paintPanel(); board.changed(gObj, { commit: true }); };
  $("addFn").onclick = () => addFn();
  $("oPoi").onchange = (e) => { gObj.poi = e.target.checked; board.changed(gObj, { commit: true }); };
  $("oAsym").onchange = (e) => { gObj.asym = e.target.checked; board.changed(gObj, { commit: true }); };
  $("gKb").onclick = () => { kbOn = !kbOn; paintKeys(); };
  buildKeys();
}

/* keypad (same keys as Ipazia, trimmed) */
const num = (d) => ({ l: d, ins: d });
const LAYERS = [
  { label: "123", keys: [
    { l: "<i>x</i>", ins: "x", c: "hero" }, num("7"), num("8"), num("9"), { l: "÷", ins: "\\div ", c: "op" }, { l: "⌫", cmd: "deleteBackward", c: "ctl" },
    { l: "x²", ins: "#@^{2}", c: "fn2" }, num("4"), num("5"), num("6"), { l: "×", ins: "\\times ", c: "op" }, { l: "◀", cmd: "moveToPreviousChar", c: "ctl" },
    { l: "xⁿ", ins: "#@^{#?}", c: "fn2" }, num("1"), num("2"), num("3"), { l: "−", ins: "-", c: "op" }, { l: "▶", cmd: "moveToNextChar", c: "ctl" },
    { l: "a/b", ins: "\\frac{#@}{#?}", c: "fn2" }, num("0"), { l: ".", ins: "." }, { l: "( )", ins: "\\left(#?\\right)", c: "fn2" }, { l: "+", ins: "+", c: "op" }, { l: "√", ins: "\\sqrt{#?}", c: "fn2" },
  ] },
  { label: "ƒ", keys: [
    { l: "sin", ins: "\\sin\\left(#?\\right)", c: "fn2" }, { l: "cos", ins: "\\cos\\left(#?\\right)", c: "fn2" }, { l: "tan", ins: "\\tan\\left(#?\\right)", c: "fn2" },
    { l: "ln", ins: "\\ln\\left(#?\\right)", c: "fn2" }, { l: "log", ins: "\\log\\left(#?\\right)", c: "fn2" }, { l: "|x|", ins: "\\left|#?\\right|", c: "fn2" },
    { l: "sin⁻¹", ins: "\\sin^{-1}\\left(#?\\right)", c: "fn2" }, { l: "cos⁻¹", ins: "\\cos^{-1}\\left(#?\\right)", c: "fn2" }, { l: "tan⁻¹", ins: "\\tan^{-1}\\left(#?\\right)", c: "fn2" },
    { l: "eˣ", ins: "\\exponentialE^{#?}", c: "fn2" }, { l: "10ˣ", ins: "10^{#?}", c: "fn2" }, { l: "ⁿ√", ins: "\\sqrt[#?]{#?}", c: "fn2" },
    { l: "π", ins: "\\pi", c: "fn2" }, { l: "e", ins: "\\exponentialE", c: "fn2" }, { l: "( )", ins: "\\left(#?\\right)", c: "fn2" },
    { l: "◀", cmd: "moveToPreviousChar", c: "ctl" }, { l: "▶", cmd: "moveToNextChar", c: "ctl" }, { l: "⌫", cmd: "deleteBackward", c: "ctl" },
  ] },
  { label: "a b c", keys: [
    ...["a", "b", "c", "d", "k", "m"].map((s) => ({ l: `<i>${s}</i>`, ins: s, c: "hero" })),
    { l: "<i>x</i>", ins: "x", c: "fn2" }, { l: "π", ins: "\\pi", c: "fn2" }, { l: "e", ins: "\\exponentialE", c: "fn2" }, { l: "( )", ins: "\\left(#?\\right)", c: "fn2" }, { l: "◀", cmd: "moveToPreviousChar", c: "ctl" }, { l: "⌫", cmd: "deleteBackward", c: "ctl" },
  ] },
];
function buildKeys() {
  const tabs = $("ktabs");
  LAYERS.forEach((L, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = L.label; b.addEventListener("pointerdown", (e) => e.preventDefault()); b.onclick = () => { layer = i; paintKeys(); }; tabs.appendChild(b); });
}
function press(k) {
  const r = activeRow && rows.includes(activeRow) ? activeRow : rows[rows.length - 1]; if (!r) return;
  if (k.cmd) r.mf.executeCommand(k.cmd); else r.mf.insert(k.ins.startsWith("#@") && !r.mf.value.trim() ? "x" + k.ins.slice(2) : k.ins, { focus: true, selectionMode: "placeholder" });   // x² on an empty field means x^2
  if (!coarse) r.mf.focus({ preventScroll: true });
  r.fn.src = r.mf.value; paintPanel(); touched();
}
function paintKeys() {
  $("keys").hidden = !kbOn; $("gKb").setAttribute("aria-pressed", String(kbOn));
  if (!kbOn) return;
  [...$("ktabs").children].forEach((b, i) => b.setAttribute("aria-selected", String(i === layer)));
  const pad = $("kpad");
  if (pad.dataset.layer === String(layer)) return;
  pad.dataset.layer = layer; pad.textContent = "";
  for (const k of LAYERS[layer].keys) {
    const b = document.createElement("button"); b.type = "button"; b.className = k.c || ""; b.innerHTML = k.l;
    b.addEventListener("pointerdown", (e) => e.preventDefault()); b.onclick = () => press(k); pad.appendChild(b);
  }
}


/* ---------- images: file, clipboard, drop, camera, crop, opacity ---------- */
const isImg = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp|avif|svg|heic|heif)$/i.test(f.name || "");
function toggleImgMenu() { const m = $("imgmenu"), open = m.hidden; m.hidden = !open; document.querySelector('#tools [data-act="image"]').setAttribute("aria-expanded", String(open)); }
function closeImgMenu() { $("imgmenu").hidden = true; const b = document.querySelector('#tools [data-act="image"]'); if (b) b.setAttribute("aria-expanded", "false"); }
async function importFiles(files, at) {
  const list = [...files].filter(isImg);
  if (!list.length) { toast("That is not an image file."); return; }
  let n = 0;
  for (const f of list) {
    try { await board.addImage(f, at ? { x: at.x + n * 36, y: at.y + n * 36 } : undefined); n++; }
    catch (e) { console.error(e); toast("Could not open " + (f.name || "the image") + (/hei[cf]/i.test((f.type || "") + (f.name || "")) ? ": this browser does not read HEIC, share it as JPEG" : ".")); }
  }
  if (n > 1) toast(n + " images added: drag them where you want.");
}
async function pasteAny() {
  if (board.state().hasClip) { board.paste(); return; }
  try {
    const fs = [];
    for (const it of await navigator.clipboard.read()) for (const ty of it.types) if (/^image\//.test(ty)) { fs.push(new File([await it.getType(ty)], "clipboard." + ty.split("/")[1], { type: ty })); break; }
    if (fs.length) { importFiles(fs); return; }
  } catch (e) {}
  toast("Nothing to paste: copy something on the board, or copy an image in another app.");
}
function buildImages() {
  $("imFile").onclick = () => { closeImgMenu(); $("imgFile").click(); };
  $("imCam").onclick = () => { closeImgMenu(); openCam(); };
  $("imgFile").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) importFiles(f); };
  $("imgCap").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) importFiles(f); };
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#imgmenu,[data-act=image]")) closeImgMenu(); });
  document.addEventListener("paste", (e) => {
    const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.tagName === "MATH-FIELD" || t.isContentEditable)) return;
    const fs = [...(e.clipboardData ? e.clipboardData.files : [])].filter(isImg);
    if (fs.length) { e.preventDefault(); importFiles(fs); }
  });
  const wrap = $("wrap"), hasFiles = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files");
  wrap.addEventListener("dragover", (e) => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.add("dropping"); } });
  wrap.addEventListener("dragleave", (e) => { if (!wrap.contains(e.relatedTarget)) document.body.classList.remove("dropping"); });
  wrap.addEventListener("drop", (e) => {
    document.body.classList.remove("dropping");
    if (!hasFiles(e)) return; e.preventDefault();
    importFiles(e.dataTransfer.files, board.pageAt(e.clientX, e.clientY));
  });
  $("sCrop").onclick = () => board.cropStart(); $("sCropDone").onclick = () => board.cropEnd(); $("sCropReset").onclick = () => board.cropReset();
  $("sTurn").onclick = () => board.turnImage();
  $("sOp").oninput = (e) => board.setOpacity(+e.target.value / 100, false);
  $("sOp").onchange = (e) => board.setOpacity(+e.target.value / 100, true);
  $("camShot").onclick = snapPhoto; $("camDone").onclick = () => $("camDlg").close();
  $("camFlip").onclick = () => { camFacing = camFacing === "user" ? "environment" : "user"; startCam(); };
  $("camSys").onclick = () => { $("camDlg").close(); $("imgCap").click(); };
  $("camDlg").addEventListener("close", stopCam);
}
function paintImgBar() {
  if (!board) return;
  const s = board.state(), cr = !!s.cropping;
  $("imgCtl").hidden = !(s.img && !cr); $("cropCtl").hidden = !cr;
  document.querySelectorAll("#selbar .std").forEach((b) => { b.hidden = cr; });
  if (s.img && document.activeElement !== $("sOp")) $("sOp").value = Math.round(s.img.op * 100);
  $("sCrop").setAttribute("aria-pressed", String(cr));
}
/* camera: live preview, one or more shots; every shot becomes an image on the board */
let camStream = null, camFacing = "environment", camCount = 0;
function camSay(msg, bad) { const m = $("camMsg"); m.textContent = msg || ""; m.classList.toggle("bad", !!bad); }
function stopCam() { if (camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; } const v = $("camVideo"); v.srcObject = null; $("camShot").disabled = true; }
async function openCam() {
  camCount = 0; camSay("Starting the camera…"); $("camFlip").hidden = true; $("camSys").hidden = true; $("camShot").disabled = true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {        // no live camera here (old browser, or a page without https): the system camera app
    toast(window.isSecureContext === false ? "The live camera needs an https page: opening the system camera." : "No live camera in this browser: opening the system camera."); $("imgCap").click(); return;
  }
  $("camDlg").showModal(); await startCam();
}
async function startCam() {
  stopCam(); camSay("Starting the camera…");
  const v = $("camVideo");
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: camFacing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (!$("camDlg").open) { stopCam(); return; }
    v.srcObject = camStream; await v.play().catch(() => {});
    const st = camStream.getVideoTracks()[0].getSettings ? camStream.getVideoTracks()[0].getSettings() : {};
    v.style.transform = (st.facingMode ? st.facingMode === "user" : camFacing === "user") ? "scaleX(-1)" : "";        // a front camera is shown as a mirror
    $("camShot").disabled = false; camSay(camCount ? `${camCount} photo${camCount > 1 ? "s" : ""} added. Take another, or press Done.` : "Point the camera and press the button.");
    try { $("camFlip").hidden = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput").length < 2; } catch (e) {}
  } catch (e) {
    const n = e && e.name;
    camSay(n === "NotAllowedError" || n === "SecurityError" ? "The camera is blocked. Allow it in the browser (padlock next to the address), then reopen this window." : n === "NotFoundError" || n === "OverconstrainedError" ? "No camera found on this device." : n === "NotReadableError" ? "The camera is in use by another app." : "Could not start the camera: " + (e && e.message || e), true);
    $("camSys").hidden = false;
  }
}
function snapPhoto() {
  const v = $("camVideo"); if (!v.videoWidth) return;
  const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
  const f = $("camFlash"); f.classList.add("on"); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove("on")));
  board.addImage(c).then(() => { camCount++; camSay(`${camCount} photo${camCount > 1 ? "s" : ""} added. Take another, or press Done.`); }).catch((e) => camSay("Could not keep the photo: " + (e.message || e), true));
}

/* ---------- start ---------- */
function onChange(type, data) {
  if (!board) return;
  if (type === "state") paintState();
  else if (type === "selection" || type === "layout") { placeSelBar(); paintImgBar(); }
  else if (type === "graph") showPanel(data);
  else if (type === "graphEdit" && data === gObj) paintPanel();
  else if (type === "toast") toast(data);
}
buildRail(); buildBar(); buildPanel(); buildImages();
board = createBoard($("cv"), { storageKey: "ardesia-v1", onChange });
window.ardesia = board;
paintState(); placeSelBar();
document.addEventListener("pointerdown", (e) => { if (e.target.closest(".gpanel,.pop,.bar,.rail,.selbar")) return; if (document.activeElement && document.activeElement.tagName === "MATH-FIELD") document.activeElement.blur(); }, true);
new MutationObserver(() => paintPanel()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-theme"] });
