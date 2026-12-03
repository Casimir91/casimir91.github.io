/* Lab Report — a Markdown editor for lab reports.
   Text, tables, formulas (MathLive) and pictures; export = the browser's "Save as PDF".
   Everything stays in this browser. Pictures sent by other tools arrive through report-bridge.js.

   Safety: the Markdown parser never lets raw HTML through (it is shown as text), the result is
   filtered again by DOMPurify, pictures from the internet are not loaded, and the page has a
   Content-Security-Policy. */
import { convertLatexToMarkup } from "./vendor/mathlive/mathlive.min.mjs";
import { putImage, putImageAs, getImage, listImages, deleteImage, takeInbox } from "./report-bridge.js";

const $ = (id) => document.getElementById(id);
const KEY = "report-text-v1", PREV = "report-prev-v1";
const ta = $("src"), paper = $("paper"), statusEl = $("status");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
window.name = "toolbox-report";   // lets report-bridge.js find this tab by name

const STARTER = `# Title of the experiment

**Name:** …  **Class:** …  **Date:** …

## 1. Aim
What do you want to find out?

## 2. Apparatus
- …

## 3. Method
1. …

## 4. Results
Use **Table** to build a data table, **Picture** (or paste a screenshot) to add a graph.

| Trial | Time (s) | Distance (m) |
| ---: | ---: | ---: |
| 1 | 0.52 | 1.00 |
| 2 | 0.50 | 1.00 |

## 5. Analysis
Formulas go between dollar signs, for example $v=\\dfrac{\\Delta s}{\\Delta t}$.

## 6. Conclusion
…
`;

/* ---------- small helpers ---------- */
let toastT;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3800);
}
function ask(title, body, yes = "OK", no = "Cancel") {
  return new Promise((res) => {
    const d = $("askDlg");
    $("askTitle").textContent = title; $("askBody").textContent = body;
    $("askYes").textContent = yes; $("askNo").textContent = no;
    const done = (v) => { d.close(); res(v); };
    $("askYes").onclick = () => done(true);
    $("askNo").onclick = () => done(false);
    d.oncancel = () => res(false);
    d.showModal();
  });
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
const asDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
const fromDataURL = async (u) => { const [h, b] = u.split(","); const bin = atob(b); const a = new Uint8Array(bin.length); for (let i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: /^data:([^;]+)/.exec(h)[1] }); };
const persist = () => { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {} };

/* ---------- Markdown → safe HTML ---------- */
const tables = [];                       // the table tokens of the last render, in page order
const mathBlock = {
  name: "mathBlock", level: "block",
  start: (src) => { const i = src.indexOf("$$"); return i < 0 ? undefined : i; },
  tokenizer(src) { const m = /^\$\$\n?([\s\S]+?)\n?\$\$(?:\n|$)/.exec(src); if (m) return { type: "mathBlock", raw: m[0], tex: m[1].trim() }; },
  renderer: (t) => `<div class="m block" data-tex="${esc(t.tex)}"></div>\n`,
};
const mathInline = {
  name: "mathInline", level: "inline",
  start: (src) => { const i = src.indexOf("$"); return i < 0 ? undefined : i; },
  tokenizer(src) { const m = /^\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/.exec(src); if (m) return { type: "mathInline", raw: m[0], tex: m[1] }; },
  renderer: (t) => `<span class="m" data-tex="${esc(t.tex)}"></span>`,
};
const md = new marked.Marked({ gfm: true, breaks: false });
md.use({
  extensions: [mathBlock, mathInline],
  walkTokens(t) { if (t.type === "table") tables.push(t); },
  renderer: {
    html: ({ text }) => esc(text),                         // raw HTML is shown as text, never run
    image({ href, text }) {
      const m = /^img:([a-z0-9]+)$/.exec(href || "");
      if (m) return `<img data-img="${m[1]}" alt="${esc(text)}">`;
      if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(href || "")) return `<img src="${esc(href)}" alt="${esc(text)}">`;
      return `<span class="noimg">[picture not shown: ${esc(text || "from the internet")}]</span>`;
    },
  },
});
const PURIFY = {
  ALLOWED_TAGS: ["p", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "del", "code", "pre", "blockquote", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "hr", "br", "a", "img", "span", "div", "sub", "sup", "input"],
  ALLOWED_ATTR: ["href", "src", "alt", "title", "class", "data-tex", "data-img", "align", "type", "checked", "disabled", "start"],
  ALLOW_DATA_ATTR: false,
  ADD_URI_SAFE_ATTR: ["data-tex", "data-img", "align", "start"],   // values that are not links: do not run them through the link filter
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|#|data:image\/(?:png|jpe?g|gif|webp);)/i,
  RETURN_DOM_FRAGMENT: true,
};
DOMPurify.addHook("afterSanitizeAttributes", (n) => {
  if (n.tagName === "A") { n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener noreferrer"); }
  if (n.tagName === "INPUT") { n.setAttribute("type", "checkbox"); n.setAttribute("disabled", ""); }
});

const urlCache = new Map();
async function imgURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const r = await getImage(id).catch(() => null);
  if (!r) return null;
  const u = URL.createObjectURL(r.blob); urlCache.set(id, u); return u;
}

let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  tables.length = 0;
  const frag = DOMPurify.sanitize(md.parse(ta.value), PURIFY);

  frag.querySelectorAll(".m").forEach((el) => {            // formulas
    const tex = el.dataset.tex || "";
    try { el.innerHTML = DOMPurify.sanitize(convertLatexToMarkup(tex, { defaultMode: el.classList.contains("block") ? "math" : "inline-math" })); }
    catch (e) { el.textContent = `$${tex}$`; el.classList.add("bad"); }
  });
  const pending = [];
  frag.querySelectorAll("img[data-img]").forEach((img) => {  // pictures kept in this browser
    const id = img.dataset.img, u = urlCache.get(id);
    if (u) img.src = u; else pending.push(img);
    const p = img.parentElement;
    if (p && p.tagName === "P" && [...p.childNodes].every((n) => n === img || (n.nodeType === 3 && !n.textContent.trim()))) {
      const fig = document.createElement("figure");
      fig.appendChild(img);
      if (img.alt.trim()) { const c = document.createElement("figcaption"); c.textContent = img.alt; fig.appendChild(c); }
      p.replaceWith(fig);
    }
  });
  frag.querySelectorAll("table").forEach((t) => t.setAttribute("title", "Click to edit this table"));

  if (seq !== renderSeq) return;
  paper.replaceChildren(frag);
  await Promise.all(pending.map(async (img) => {
    const u = await imgURL(img.dataset.img);
    if (u) { img.src = u; try { await img.decode(); } catch (e) {} }
    else { img.classList.add("missing"); img.alt = (img.alt || "picture") + " (not on this computer)"; }
  }));
}

/* ---------- autosave ---------- */
let primary = true, saveT, renderT;
function save() {
  if (!primary) return;
  const ok = lsSet(KEY, ta.value);
  const d = new Date();
  statusEl.textContent = ok ? `Saved ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} on this computer` : "Could not save: storage is full or blocked";
}
ta.addEventListener("input", () => {
  clearTimeout(renderT); renderT = setTimeout(render, 120);
  clearTimeout(saveT); saveT = setTimeout(save, 400);
});

/* ---------- editing helpers (they keep the textarea's own undo) ---------- */
function put(text, from = ta.selectionStart, to = ta.selectionEnd) {
  ta.focus(); ta.setSelectionRange(from, to);
  let ok = false;
  try { ok = document.execCommand && document.execCommand("insertText", false, text); } catch (e) {}
  if (!ok) { ta.setRangeText(text, from, to, "end"); ta.dispatchEvent(new Event("input", { bubbles: true })); }
}
function wrap(a, b = a, ph = "text") {
  const s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e) || ph;
  put(a + sel + b, s, e); ta.setSelectionRange(s + a.length, s + a.length + sel.length);
}
function lines(fn) {
  const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd, ls = v.lastIndexOf("\n", s - 1) + 1;
  let le = v.indexOf("\n", e); if (le < 0) le = v.length;
  const out = v.slice(ls, le).split("\n").map(fn).join("\n");
  put(out, ls, le); ta.setSelectionRange(ls, ls + out.length);
}
function heading(n) {
  const mark = "#".repeat(n) + " ";
  lines((l) => (l.startsWith(mark) ? l.slice(mark.length) : mark + l.replace(/^#{1,6}\s*/, "")));
}
function listOf(kind) {
  let i = 0;
  lines((l) => { const t = l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""); return kind === "ul" ? "- " + t : `${++i}. ${t}`; });
}
/** where a new block goes: after the selection, and never inside a picture line */
function insertPoint() {
  const v = ta.value, e = ta.selectionEnd, ls = v.lastIndexOf("\n", e - 1) + 1;
  let le = v.indexOf("\n", e); if (le < 0) le = v.length;
  return /^!\[[^\]]*\]\(img:[a-z0-9]+\)\s*$/.test(v.slice(ls, le)) ? le : e;
}
/** inserts a block with blank lines around it (it never replaces the selection); returns where the block starts */
function putBlock(text) {
  const v = ta.value, s = insertPoint(), before = v.slice(0, s), after = v.slice(s);
  const pre = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const post = after === "" || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  put(pre + text + post, s, s);
  return s + pre.length;
}

/* ---------- pictures ---------- */
async function shrink(blob) {                               // keep the report light: ≤ 1800 px, ≤ ~3 MB
  if (blob.size <= 3e6 && /png|gif|webp/.test(blob.type) || blob.size <= 1.2e6) return blob;
  try {
    const bmp = await createImageBitmap(blob), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    return (await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88))) || blob;
  } catch (e) { return blob; }
}
function insertFigure(id, caption = "Caption", selectCaption = true) {
  caption = caption.replace(/[\[\]\n]+/g, " ").trim() || "Caption";
  const at = putBlock(`![${caption}](img:${id})`);
  if (selectCaption) ta.setSelectionRange(at + 2, at + 2 + caption.length);   // ready to type the real caption
}
async function addPictureFiles(files) {
  const imgs = [...files].filter((f) => /^image\/(png|jpe?g|gif|webp)$/.test(f.type));
  if (!imgs.length) return false;
  persist();
  for (const [i, f] of imgs.entries()) { const id = await putImage(await shrink(f), f.name); insertFigure(id, "Caption", i === imgs.length - 1); }
  return true;
}
ta.addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (files.some((f) => f.type.startsWith("image/"))) { e.preventDefault(); addPictureFiles(files); }
});
ta.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) e.preventDefault(); });
ta.addEventListener("drop", (e) => {
  const files = [...(e.dataTransfer?.files || [])];
  if (files.some((f) => f.type.startsWith("image/"))) { e.preventDefault(); addPictureFiles(files); }
});
$("imgFile").addEventListener("change", (e) => { addPictureFiles(e.target.files); e.target.value = ""; });

/* pictures sent by other tools (report-bridge.js) */
async function drainInbox() {
  if (!primary) return;
  let items = [];
  try { items = await takeInbox(); } catch (e) { return; }
  for (const [i, it] of items.entries()) { persist(); insertFigure(it.id, it.title || "Caption", i === items.length - 1); }
  if (items.length) toast(items.length === 1 ? "Picture added at the cursor" : `${items.length} pictures added at the cursor`);
}
const channel = "BroadcastChannel" in window ? new BroadcastChannel("toolbox-report") : null;
if (channel) channel.onmessage = (e) => { if (e.data === "inbox") drainInbox(); };

/* ---------- table editor ---------- */
let grid = [], onTableOk = null, focusAt = null;
const tg = $("tgrid"), tdlg = $("tblDlg");
const NUM = /^[+\-−]?\d+(?:[.,]\d+)?(?:[eE][+\-−]?\d+)?$/;
function gridToMd(g) {
  const cell = (s) => String(s ?? "").replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|").trim();
  const cols = g[0].length;
  const num = Array.from({ length: cols }, (_, c) => { const v = g.slice(1).map((r) => cell(r[c])).filter(Boolean); return v.length > 0 && v.every((x) => NUM.test(x)); });
  const row = (r) => "| " + r.map((x) => cell(x) || " ").join(" | ") + " |";
  return [row(g[0]), "| " + num.map((n) => (n ? "---:" : "---")).join(" | ") + " |", ...g.slice(1).map(row)].join("\n");
}
function drawGrid() {
  const cols = grid[0].length;
  let h = "<thead><tr><td></td>";
  for (let c = 0; c < cols; c++) h += `<th class="cc"><button type="button" class="mini" data-a="addc" data-c="${c}" title="Add a column after this one" aria-label="Add a column after column ${c + 1}">+</button> <button type="button" class="mini" data-a="delc" data-c="${c}" title="Remove this column" aria-label="Remove column ${c + 1}"${cols < 2 ? " disabled" : ""}>−</button></th>`;
  h += "</tr></thead><tbody>";
  grid.forEach((row, r) => {
    h += `<tr><th class="rc"><button type="button" class="mini" data-a="addr" data-r="${r}" title="Add a row after this one" aria-label="Add a row after ${r ? "row " + r : "the header"}">+</button> <button type="button" class="mini" data-a="delr" data-r="${r}" title="Remove this row" aria-label="Remove ${r ? "row " + r : "the header"}"${r === 0 || grid.length < 3 ? " disabled" : ""}>−</button></th>`;
    row.forEach((v, c) => { h += `<td><input data-r="${r}" data-c="${c}" value="${esc(v)}" class="${r === 0 ? "hd" : ""}" autocomplete="off" aria-label="${r === 0 ? "Header" : "Row " + r}, column ${c + 1}"></td>`; });
    h += "</tr>";
  });
  tg.innerHTML = h + "</tbody>";
  if (focusAt) { const i = tg.querySelector(`input[data-r="${focusAt[0]}"][data-c="${focusAt[1]}"]`); if (i) { i.focus(); i.select(); } focusAt = null; }
}
tg.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-a]"); if (!b || b.disabled) return;
  const r = +b.dataset.r, c = +b.dataset.c, cols = grid[0].length;
  switch (b.dataset.a) {
    case "addc": grid.forEach((row) => row.splice(c + 1, 0, "")); focusAt = [0, c + 1]; break;
    case "delc": grid.forEach((row) => row.splice(c, 1)); focusAt = [0, Math.max(0, c - 1)]; break;
    case "addr": grid.splice(r + 1, 0, Array(cols).fill("")); focusAt = [r + 1, 0]; break;
    case "delr": grid.splice(r, 1); focusAt = [Math.max(1, r - 1), 0]; break;
  }
  drawGrid();
});
tg.addEventListener("input", (e) => { const i = e.target; if (i.matches("input[data-r]")) grid[+i.dataset.r][+i.dataset.c] = i.value; });
tg.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || !e.target.matches("input[data-r]")) return;
  e.preventDefault();
  const r = +e.target.dataset.r, c = +e.target.dataset.c;
  if (r + 1 >= grid.length) grid.push(Array(grid[0].length).fill(""));
  focusAt = [r + 1, c]; drawGrid();
});
tg.addEventListener("paste", (e) => {                       // cells copied from a spreadsheet
  const i = e.target, t = e.clipboardData.getData("text");
  if (!i.matches("input[data-r]") || !/[\t\n]/.test(t.replace(/\r?\n$/, ""))) return;
  e.preventDefault();
  const rows = t.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
  const r0 = +i.dataset.r, c0 = +i.dataset.c;
  rows.forEach((cells, dr) => cells.forEach((v, dc) => {
    while (grid.length <= r0 + dr) grid.push(Array(grid[0].length).fill(""));
    while (grid[0].length <= c0 + dc) grid.forEach((row) => row.push(""));
    grid[r0 + dr][c0 + dc] = v.trim();
  }));
  focusAt = [r0, c0]; drawGrid();
});
function openTable(initial, okLabel, cb) {
  grid = initial.map((r) => r.slice()); onTableOk = cb;
  $("tOk").textContent = okLabel; focusAt = [1, 0]; drawGrid(); tdlg.showModal();
}
$("tCancel").onclick = () => tdlg.close();
$("tOk").onclick = () => { const f = onTableOk; tdlg.close(); if (f) f(gridToMd(grid)); };
function newTable() {
  openTable([["Trial", "Quantity (unit)", "Quantity (unit)"], ["", "", ""], ["", "", ""], ["", "", ""]], "Insert table",
    (m) => putBlock(m));
}
const cellText = (c) => String(c.text || "").replace(/\\\|/g, "|");
function editTable(i) {
  const tok = tables[i]; if (!tok) return;
  const raw = tok.raw; let k = 0;
  for (let j = 0; j < i; j++) if (tables[j].raw === raw) k++;
  let pos = -1, from = 0;
  for (let n = 0; n <= k; n++) { pos = ta.value.indexOf(raw, from); if (pos < 0) break; from = pos + raw.length; }
  if (pos < 0) { toast("This table is inside a list or a quote, or the text just changed: edit it in the text."); return; }
  const trail = (/\n+$/.exec(raw) || [""])[0];
  openTable([tok.header.map(cellText), ...tok.rows.map((r) => r.map(cellText))], "Update table",
    (m) => put(m + trail, pos, pos + raw.length));
}
paper.addEventListener("click", (e) => {
  const t = e.target.closest("table"); if (!t) return;
  editTable([...paper.querySelectorAll("table")].indexOf(t));
});

/* ---------- template links, backups, PDF ---------- */
const NOTES = `# Topic of the lesson

*Date: …*

## Key ideas
- …
- …

## Key terms
- **term** — meaning
- **term** — meaning

## Questions
- …

## Summary
…
`;
// Ready-made formats. To add one: a new entry here (id, name, what it is, starter text).
const FORMATS = {
  report: { name: "Lab report", desc: "Aim, apparatus, method, results table, analysis, conclusion.", starter: STARTER, file: "lab-report", fallback: "Lab report" },
  notes:  { name: "Notes", desc: "A title and bullet points: key ideas, key terms, questions, summary.", starter: NOTES, file: "notes", fallback: "Notes" },
};
const FKEY = "report-format-v1", ZKEY = "report-zoom-v1";
let format = FORMATS[lsGet(FKEY)] ? lsGet(FKEY) : "report";
function setFormat(f) {
  format = FORMATS[f] ? f : "report"; lsSet(FKEY, format);
  paper.dataset.format = format; $("fmtName").textContent = FORMATS[format].name;
}
const isStarter = (t) => Object.values(FORMATS).some((x) => x.starter.trim() === t.trim());
const b64u = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s) => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
async function pipe(stream, u8, limit = 400000) {
  const w = stream.writable.getWriter(); w.write(u8).catch(() => {}); w.close().catch(() => {});
  const rd = stream.readable.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > limit) { rd.cancel(); throw new Error("too big"); } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
async function makeLink() {
  const bytes = new TextEncoder().encode(ta.value);
  const base = location.origin + location.pathname;
  const f = `&f=${format}`;
  if (typeof CompressionStream === "function") return `${base}#t=${b64u(await pipe(new CompressionStream("deflate-raw"), bytes, 1e7))}${f}`;
  return `${base}#u=${b64u(bytes)}${f}`;
}
async function readHash() {
  const m = /^#([tu])=([A-Za-z0-9_-]+)(?:&f=([a-z]+))?$/.exec(location.hash); if (!m) return null;
  try {
    const raw = unb64u(m[2]);
    const text = new TextDecoder().decode(m[1] === "t" ? await pipe(new DecompressionStream("deflate-raw"), raw) : raw);
    return { text, format: FORMATS[m[3]] ? m[3] : "report" };
  } catch (e) { return null; }
}
function setText(text, f) {
  lsSet(PREV, ta.value); if (f) setFormat(f);
  ta.value = text; ta.setSelectionRange(0, 0); save(); render();
}
async function applyTemplateFromLink() {
  if (!/^#[tu]=/.test(location.hash)) return;
  const got = await readHash();
  history.replaceState(null, "", location.pathname);
  if (got == null) { toast("This template link is damaged."); return; }
  const t = got.text, cur = ta.value.trim();
  if (cur && !isStarter(cur) && cur !== t.trim()) {
    const yes = await ask("Start from this template?", "You opened a link that carries a report template. Your current text is kept: File ▸ Restore previous text brings it back.", "Use the template", "Keep my text");
    if (!yes) return;
  }
  setText(t, got.format); toast("Template loaded");
}

addEventListener("hashchange", () => { if (primary) applyTemplateFromLink(); });   // a template link opened in a tab that is already open

function usedIds(text) { return [...text.matchAll(/\(img:([a-z0-9]+)\)/g)].map((m) => m[1]); }
async function backup() {
  persist();
  const images = {};
  for (const id of new Set(usedIds(ta.value))) { const r = await getImage(id).catch(() => null); if (r) images[id] = { name: r.name || "", data: await asDataURL(r.blob) }; }
  const json = JSON.stringify({ app: "toolbox-report", v: 1, saved: new Date().toISOString(), format, text: ta.value, images });
  download(new Blob([json], { type: "application/json" }), `${FORMATS[format].file}-${stamp()}.json`);
  toast("Backup downloaded");
}
async function openBackup(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== "toolbox-report" || typeof j.text !== "string") throw new Error("not a report backup");
    for (const [id, im] of Object.entries(j.images || {})) {
      if (!/^[a-z0-9]{1,16}$/.test(id) || !/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(im.data || "")) continue;
      await putImageAs(id, await fromDataURL(im.data), String(im.name || ""));
    }
    setText(j.text, FORMATS[j.format] ? j.format : "report"); toast("Backup opened");
  } catch (e) { toast("This file is not a report backup."); }
}
async function exportPDF() {
  $("rp").dataset.view = "view"; await render();
  const h = paper.querySelector("h1"), old = document.title;
  document.title = ((h && h.textContent.trim()) || FORMATS[format].fallback).replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80);
  const back = () => { document.title = old; removeEventListener("afterprint", back); };
  addEventListener("afterprint", back);
  print();
}

/* ---------- toolbar, menu, tabs ---------- */
const ACT = {
  h1: () => heading(1), h2: () => heading(2), h3: () => heading(3),
  bold: () => wrap("**"), italic: () => wrap("*"),
  ul: () => listOf("ul"), ol: () => listOf("ol"),
  table: newTable,
  image: () => $("imgFile").click(),
  math: () => wrap("$", "$", "x^2"),
  pdf: exportPDF,
  backup, open: () => $("bakFile").click(),
  md: () => download(new Blob([ta.value], { type: "text/markdown;charset=utf-8" }), `${FORMATS[format].file}-${stamp()}.md`),
  link: async () => {
    const l = await makeLink();
    try { await navigator.clipboard.writeText(l); toast(`Template link copied (${l.length} characters)`); }
    catch (e) { prompt("Copy this link:", l); }
  },
  restore: () => { const p = lsGet(PREV); if (p == null) { toast("There is no previous text."); return; } const cur = ta.value; ta.value = p; lsSet(PREV, cur); save(); render(); toast("Previous text restored"); },
  new: newDocument,
  zin: () => setZoom(zoom + 0.1), zout: () => setZoom(zoom - 0.1), zreset: () => setZoom(1),
};
/* ---------- text size (screen only; the PDF keeps its own size) ---------- */
let zoom = 1;
function setZoom(z) {
  zoom = Math.min(2, Math.max(0.7, Math.round(z * 10) / 10));
  document.documentElement.style.setProperty("--rz", String(zoom));
  $("zval").textContent = Math.round(zoom * 100) + "%";
  lsSet(ZKEY, String(zoom));
}
/* ---------- new document from a ready-made format ---------- */
function newDocument() {
  const dlg = $("newDlg"), list = $("fmtList"); list.textContent = "";
  for (const [id, f] of Object.entries(FORMATS)) {
    const b = document.createElement("button"); b.type = "button";
    const t = document.createElement("strong"); t.textContent = f.name;
    const d = document.createElement("span"); d.textContent = f.desc;
    b.append(t, d); if (id === format) b.setAttribute("aria-current", "true");
    b.onclick = () => { dlg.close(); setText(f.starter, id); if (matchMedia("(pointer: fine)").matches) ta.focus(); toast(`New ${f.name.toLowerCase()}`); };
    list.append(b);
  }
  dlg.showModal();
}
$("newCancel").onclick = () => $("newDlg").close();
document.querySelector(".tools").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  $("fileMenu").open = false;
  const f = ACT[b.dataset.act]; if (f) f();
});
document.addEventListener("click", (e) => { const m = $("fileMenu"); if (m.open && !m.contains(e.target)) m.open = false; });
$("bakFile").addEventListener("change", (e) => { if (e.target.files[0]) openBackup(e.target.files[0]); e.target.value = ""; });
ta.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (e.key === "b") { e.preventDefault(); wrap("**"); } else if (e.key === "i") { e.preventDefault(); wrap("*"); }
});
const setView = (v) => { $("rp").dataset.view = v; $("tabWrite").setAttribute("aria-selected", String(v === "write")); $("tabView").setAttribute("aria-selected", String(v === "view")); if (v === "view") render(); };
$("tabWrite").onclick = () => setView("write");
$("tabView").onclick = () => setView("view");

/* ---------- one editor at a time (two tabs would overwrite each other) ---------- */
function setPrimary(on) {
  primary = on; ta.readOnly = !on; $("banner").hidden = on;
  document.querySelectorAll(".tools button").forEach((b) => { b.disabled = !on && b.dataset.act !== "pdf"; });
}
if (navigator.locks) {
  const hold = () => navigator.locks.request("toolbox-report-editor", { ifAvailable: true }, async (lock) => {
    if (!lock) { setPrimary(false); return; }
    await new Promise(() => {});                           // keep the lock until this tab closes
  }).catch(() => setPrimary(false));                       // our lock was taken over
  hold();
  $("takeover").onclick = () => {
    navigator.locks.request("toolbox-report-editor", { steal: true }, async () => {
      ta.value = lsGet(KEY) ?? FORMATS[format].starter; setFormat(lsGet(FKEY)); setPrimary(true); render(); drainInbox();
      await new Promise(() => {});
    }).catch(() => setPrimary(false));
  };
}

/* ---------- start ---------- */
(async function start() {
  const saved = lsGet(KEY);
  setFormat(format); setZoom(parseFloat(lsGet(ZKEY)) || 1);
  ta.value = saved == null ? FORMATS[format].starter : saved;
  await render();
  await applyTemplateFromLink();
  await drainInbox();
  if (matchMedia("(pointer: fine)").matches && primary) ta.focus({ preventScroll: true });
  save();
  // pictures that are no longer used (and older than a day) are dropped, so the report stays light
  setTimeout(async () => {
    if (!primary) return;
    try {
      const used = new Set([...usedIds(ta.value), ...usedIds(lsGet(PREV) || "")]);
      for (const im of await listImages()) if (!used.has(im.id) && Date.now() - im.created > 864e5) await deleteImage(im.id);
    } catch (e) {}
  }, 4000);
})();
