/* Snake Lab: a data-analysis playground in the browser (Pyodide).
   Left: data, columns, blocks. Right: graph, code under it, reading notes.
   Every block adds a piece of ordinary Python to one script (snake-blocks.js builds it); the script
   is editable and runs in Pyodide (snake.py: loads the table into `df`, runs code, returns text and figures). */
import {
  GROUPS, BLOCKS, blockById, defaultColumns, tileAvailability, bestVariant, addStep, removeStep,
  setVariant, prune, buildScript, snippetFor, notesFor, defaultVariant, SHOW_MARK,
} from "./snake-blocks.js";

const PYO = (window.SNAKE_PYODIDE_URL || "https://cdn.jsdelivr.net/pyodide/v0.28.1/full/").replace(/\/?$/, "/");
const PACKAGES = ["numpy", "pandas", "scipy", "matplotlib"];
const LS_KEY = "snake-lab-v2";
const MAX_BYTES = 15 * 1024 * 1024;

const EXAMPLES = [
  { id: "tea", name: "Cooling tea", desc: "time, temperature, uncertainty: an exponential fit", steps: [["points"], ["curve", "exp"]] },
  { id: "pendulum", name: "Pendulum", desc: "length and period: a power law with exponent ½", steps: [["points"], ["curve", "power"]] },
  { id: "plants", name: "Plant growth", desc: "3 fertilizers, a few gaps: groups, t-test, ANOVA", cols: { x: "", y: "height_cm", group: "fertilizer" }, steps: [["groups"]] },
  { id: "sensor", name: "Sensor and its noises", desc: "a 5 Hz wave plus white, pink and brown noise", steps: [["points"], ["spectrum"]] },
  { id: "survey", name: "Exam survey", desc: "phone or laptop, passed or not: a χ² test", steps: [["relate", "cat"]] },
];

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const store = {
  get() { try { return JSON.parse(localStorage.getItem(LS_KEY) || "{}"); } catch (e) { return {}; } },
  set(o) { try { localStorage.setItem(LS_KEY, JSON.stringify({ ...store.get(), ...o })); } catch (e) { /* storage unavailable: fine */ } },
};

/* ---------- state ---------- */
const S = {
  py: null, ready: false, busy: false, wantRun: false, tm: 0,
  cols: [], n: 0, dataName: "", exId: null,
  p: { x: "", y: "", sig: "", group: "", group2: "" },
  steps: [], focus: null,
  built: "", dirty: false, ranges: [], figLabels: [], figOwners: [], hl: null, errLine: null,
  figs: [], figIdx: 0, autoPick: false,
  hist: [], hi: 0,
};
S.readyP = new Promise((res) => { S.resolveReady = res; });

/* ---------- Python bridge ---------- */
async function py(fn, arg) {
  S.py.globals.set("_arg", arg);
  return await S.py.runPythonAsync(`${fn}(_arg)`);
}
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.onload = res;
    s.onerror = () => rej(new Error("could not download Python (" + src + ")"));
    document.head.append(s);
  });
}
function setEngine(text, state) {
  const e = $("#engine");
  e.textContent = text; e.dataset.state = state;
}
function themeSpec() {
  const cs = getComputedStyle(document.documentElement);
  const g = (n) => cs.getPropertyValue(n).trim();
  return JSON.stringify({ dark: document.documentElement.dataset.mode === "dark", card: g("--t-card"), fg: g("--t-fg"), mu: g("--t-mu"), line: g("--t-line") });
}
async function pushTheme() { if (S.ready) { await py("sk_theme", themeSpec()); if (S.figs.length && !S.busy) schedule(60); } }
new MutationObserver(pushTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-theme"] });

async function boot() {
  setEngine("Starting Python… (about 30 MB the first time, then it is cached)", "busy");
  try {
    if (!window.loadPyodide) await loadScript(PYO + "pyodide.js");
    S.py = await window.loadPyodide({ indexURL: PYO });
    let shown = 0;
    await S.py.loadPackage(PACKAGES, {
      messageCallback: (m) => { if (++shown % 2 === 0) setEngine(String(m).slice(0, 70) + "…", "busy"); },
      errorCallback: () => {},
    });
    setEngine("Preparing the lab…", "busy");
    const src = await (await fetch("snake.py")).text();
    await S.py.runPythonAsync(src);
    S.ready = true;
    await pushTheme();
    setEngine("Python ready", "ok");
    $("#run").disabled = false;
    S.resolveReady();
    await restoreOrDefault();
  } catch (e) {
    setEngine("Python could not start: " + (e && e.message ? e.message : e) + ". Check the connection and reload.", "err");
  }
}

/* ---------- data ---------- */
function setMsg(t, err) { const m = $("#dataMsg"); m.textContent = t || ""; m.className = "sk-msg" + (err ? " err" : ""); }

function renderExamples() {
  const box = $("#examples");
  for (const ex of EXAMPLES) {
    box.append(h("button", { type: "button", "data-id": ex.id, "aria-pressed": "false", onclick: () => pickExample(ex) }, h("b", { text: ex.name }), h("span", { text: ex.desc })));
  }
}
async function pickExample(ex) {
  if (!S.ready) setMsg("Python is still starting: this example will load as soon as it is ready.");
  await S.readyP;
  const csv = await py("sk_example", ex.id);
  $("#paste").value = csv;
  await useCsv(csv, ex.name, ex);
}
const normCols = (p) => {
  if (p.x && p.x === p.y) p.x = "";
  if (p.sig && (p.sig === p.y || p.sig === p.x)) p.sig = "";
  if (p.group2 && p.group2 === p.group) p.group2 = "";
  return p;
};
async function useCsv(text, name, ex, restore) {
  await S.readyP;
  setMsg(""); stepMsg("");
  let r;
  try { r = JSON.parse(await py("sk_load", text)); } catch (e) { setMsg("Could not read the table: " + (e.message || e), true); return false; }
  if (r.error) { setMsg(r.error, true); showPicker(true); return false; }
  S.cols = r.cols; S.n = r.n; S.dataName = name || "data"; S.exId = ex ? ex.id : null;
  const names = new Set(r.cols.map((c) => c.name));
  const rp = restore && restore.p ? Object.fromEntries(Object.entries(restore.p).filter(([k]) => k !== "rows")) : null;
  const fromRestore = rp && Object.values(rp).every((v) => !v || names.has(v));
  S.p = normCols({ ...defaultColumns(r.cols), ...(ex && ex.cols ? ex.cols : {}), ...(fromRestore ? rp : {}) });
  S.p.rows = r.n;
  const wanted = fromRestore && restore.steps ? restore.steps : ((ex && ex.steps) || [["points"]]).map(([id, variant]) => ({ id, variant: variant || "" }));
  S.steps = [];
  for (const s of wanted) S.steps = addStep(S.steps, s.id, s.variant);
  S.steps = prune(S.steps, S.p, S.cols).steps;
  S.focus = S.steps.length ? S.steps[S.steps.length - 1].id : null;
  $("#preview").innerHTML = r.head;
  $("#peek").hidden = false;
  const b = $("#dataBadge"); b.textContent = `${r.n} × ${r.cols.length}`; b.classList.add("on");
  $("#sumName").textContent = S.dataName;
  $("#sumInfo").textContent = `${r.n} rows · ${r.cols.map((c) => c.name).join(", ")}` + (r.cols.some((c) => c.missing) ? " · has gaps" : "");
  showPicker(false);
  $$("#examples button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.id === S.exId)));
  $("#cardCols").hidden = false; $("#cardBlocks").hidden = false;
  S.dirty = false; S.hl = null; S.errLine = null; S.autoPick = true;
  renderColumns(); renderBlocks(); regen(true); renderNotes();
  persist();
  schedule(30);
  return true;
}
function persist() {
  const csv = $("#paste").value;
  store.set({ csv: csv && csv.length < 300000 ? csv : null, name: S.dataName, ex: S.exId, p: S.p, steps: S.steps });
}
function showPicker(on) { $("#dataPick").hidden = !on; $("#dataSum").hidden = on || !S.cols.length; }
async function readFile(file) {
  if (!file) return;
  if (file.size > MAX_BYTES) { setMsg("This file is larger than 15 MB: too big for the browser. Use a smaller extract.", true); return; }
  const text = await file.text();
  $("#paste").value = text.length > 2e6 ? "" : text;
  await useCsv(text, file.name, null);
}
function setupData() {
  $$(".sk-tabs button").forEach((b) => b.addEventListener("click", () => {
    $$(".sk-tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    $$(".sk-pane").forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
  }));
  $("#usePaste").addEventListener("click", () => useCsv($("#paste").value, "pasted data", null));
  $("#file").addEventListener("change", (e) => readFile(e.target.files[0]));
  $("#change").addEventListener("click", () => showPicker(true));
  const drop = $("#drop");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => readFile(e.dataTransfer.files[0]));
}

/* ---------- columns ---------- */
const COLDEFS = [
  ["x", "x (horizontal)", "num", true],
  ["y", "y (measured)", "num", true],
  ["sig", "uncertainty of y", "num", true],
  ["group", "groups / categories", "cat", true],
  ["group2", "a second category", "cat", true],
];
function renderColumns() {
  const box = $("#colSel"); box.replaceChildren();
  for (const [key, label, kind] of COLDEFS) {
    const opts = [["", "(none)"], ...S.cols.filter((c) => (kind === "num" ? c.num : c.cat)).map((c) => [c.name, c.name])];
    const sel = h("select", { "data-key": key, onchange: (e) => onColumn(key, e.target.value) }, opts.map(([v, t]) => h("option", { value: v, text: t })));
    sel.value = S.p[key] || "";
    box.append(h("label", {}, label, sel));
  }
}
function onColumn(key, value) {
  S.p[key] = value;
  normCols(S.p);
  const r = prune(S.steps, S.p, S.cols);
  S.steps = r.steps;
  stepMsg(r.dropped.length ? "Removed: " + r.dropped.map((d) => blockById(d.id).label + " (" + d.why + ")").join("; ") + "." : "");
  if (S.focus && !S.steps.some((s) => s.id === S.focus)) S.focus = S.steps.length ? S.steps[S.steps.length - 1].id : null;
  renderColumns(); renderBlocks(); renderNotes();
  S.hl = null;
  if (S.dirty) codeNote("Columns changed, but you edited the code: it was left as is. ↺ Reset rebuilds it for the new columns.");
  regen(false);
  persist(); schedule(150);
}

/* ---------- blocks ---------- */
function stepMsg(t) { const m = $("#stepMsg"); m.textContent = t || ""; }
function renderBlocks() {
  const box = $("#blocks"); box.replaceChildren();
  for (const g of GROUPS) {
    const tiles = h("div", { class: "sk-tiles" });
    for (const b of BLOCKS.filter((x) => x.group === g.id)) {
      const on = S.steps.some((s) => s.id === b.id);
      const why = on ? "" : tileAvailability(b.id, S.p, S.cols);
      tiles.append(h("button", { type: "button", class: "sk-tile", "aria-pressed": String(on), "aria-disabled": why ? "true" : null, title: why || (on ? "Press to remove this step" : "Press to add this step"), onclick: () => onTile(b.id) },
        h("b", { text: b.label }), h("span", { text: why || b.sub })));
    }
    box.append(h("div", { class: "sk-grp" }, h("h3", { text: g.name }), tiles));
  }
  renderSteps();
}
function renderSteps() {
  const box = $("#stepsNow"); box.replaceChildren();
  for (const s of S.steps) {
    const b = blockById(s.id);
    const kids = [h("button", { type: "button", class: "nm", title: "Show how to read this step", onclick: () => focusStep(s.id) }, b.label)];
    if (b.variants) {
      const sel = h("select", { "aria-label": b.label + ": which version", onchange: (e) => onVariant(s.id, e.target.value) },
        b.variants.map(([v, t]) => h("option", { value: v, text: t, disabled: !!b.avail(S.p, S.cols, v) && v !== s.variant })));
      sel.value = s.variant;
      kids.push(sel);
    }
    kids.push(h("button", { type: "button", class: "x", "aria-label": "Remove " + b.label, title: "Remove this step", onclick: () => onRemove(s.id) }, "×"));
    box.append(h("span", { class: "sk-step" + (S.focus === s.id ? " focus" : "") }, kids));
  }
}
function onTile(id) {
  const on = S.steps.some((s) => s.id === id);
  if (on) { onRemove(id); return; }
  const why = tileAvailability(id, S.p, S.cols);
  if (why) { stepMsg(blockById(id).label + ": " + why + "."); return; }
  stepMsg("");
  addBlock(id, bestVariant(id, S.p, S.cols));
}
function addBlock(id, variant) {
  const before = S.steps;
  const next = addStep(before, id, variant);
  const fresh = next.filter((s) => !before.some((o) => o.id === s.id));
  if (S.dirty) {
    const snips = snippetFor(before, id, variant, S.p, S.cols, S.n);
    appendSnippets(snips);
    codeNote("Your edits are kept: the new piece was added at the end, before “Show”.");
  }
  S.steps = next;
  S.focus = id;
  afterStepChange(fresh.map((s) => s.id));
}
function onRemove(id) {
  if (S.dirty) { stepMsg("You edited the code by hand: delete those lines yourself, or ↺ Reset to rebuild from the blocks."); return; }
  const r = removeStep(S.steps, id, S.p, S.cols);
  S.steps = r.steps;
  const others = r.dropped.filter((d) => d.id !== id);
  stepMsg(others.length ? "Also removed, because it needs it: " + others.map((d) => blockById(d.id).label).join(", ") + "." : "");
  S.focus = S.steps.length ? S.steps[S.steps.length - 1].id : null;
  S.hl = null;
  afterStepChange([]);
}
function onVariant(id, v) {
  const before = S.steps;
  const b = blockById(id);
  if (S.dirty) {
    S.steps = before.map((s) => (s.id === id ? { ...s, variant: v } : s));
    const snips = snippetFor(before.filter((s) => s.id !== id), id, v, S.p, S.cols, S.n).filter((q) => q.id === id);
    appendSnippets(snips);
    codeNote("Your edits are kept: the other version of “" + b.label + "” was added at the end.");
  } else S.steps = setVariant(before, id, v);
  S.focus = id;
  afterStepChange([id]);
}
function focusStep(id) {
  S.focus = id;
  renderSteps(); renderNotes();
  const i = S.steps.findIndex((s) => s.id === id);
  if (!S.dirty && S.ranges[i]) { S.hl = S.ranges[i]; updateGutter(); scrollCodeTo(S.hl[0]); }
}
function afterStepChange(freshIds) {
  renderBlocks();
  regen(false, freshIds);
  renderNotes();
  S.autoPick = true;
  persist();
  schedule(30);
}

/* ---------- code ---------- */
const codeEl = () => $("#code");
function codeNote(t) { $("#codeNote").textContent = t || ""; }
function updateGutter() {
  const n = codeEl().value.split("\n").length;
  const g = $("#gut");
  g.replaceChildren();
  const frag = document.createDocumentFragment();
  for (let i = 1; i <= n; i++) {
    const cls = i === S.errLine ? "err" : S.hl && i >= S.hl[0] && i <= S.hl[1] ? "new" : null;
    frag.append(h("span", { class: cls, text: String(i) }));
  }
  g.append(frag);
  g.scrollTop = codeEl().scrollTop;
}
function scrollCodeTo(line) {
  const t = codeEl();
  const lh = parseFloat(getComputedStyle(t).lineHeight) || 19;
  t.scrollTop = Math.max(0, (line - 2) * lh);
  $("#gut").scrollTop = t.scrollTop;
}
function setCode(code) { codeEl().value = code; updateGutter(); }
/* rebuild the script from the steps (only when the code was not edited by hand, or when forced) */
function regen(force, freshIds) {
  if (S.dirty && !force) return;
  const r = buildScript(S.steps, S.p, S.cols, S.n);
  S.built = r.code; S.ranges = r.ranges; S.figLabels = r.figLabels; S.figOwners = r.figOwners;
  if (force) { S.dirty = false; if (!freshIds) codeNote(""); }
  setCode(r.code);
  S.errLine = null;
  if (freshIds && freshIds.length) {
    const idx = S.steps.map((s, i) => (freshIds.includes(s.id) ? i : -1)).filter((i) => i >= 0);
    if (idx.length) { S.hl = [S.ranges[idx[0]][0], S.ranges[idx[idx.length - 1]][1]]; scrollCodeTo(S.hl[0]); updateGutter(); }
  }
}
function appendSnippets(snips) {
  if (!snips.length) return;
  const t = codeEl();
  let text = t.value;
  const body = snips.map((q) => q.code).join("\n\n");
  const i = text.lastIndexOf("\n" + SHOW_MARK);
  let start;
  if (i >= 0) {
    const prefix = text.slice(0, i) + "\n\n";
    start = prefix.split("\n").length;
    text = prefix + body + "\n" + text.slice(i);
  } else {
    const prefix = text.replace(/\s*$/, "") + "\n\n";
    start = prefix.split("\n").length;
    text = prefix + body + "\n";
  }
  t.value = text;
  S.hl = [start, start + body.split("\n").length - 1];
  S.errLine = null;
  updateGutter(); scrollCodeTo(start);
}
function setupEditor() {
  const t = codeEl();
  t.addEventListener("input", () => {
    S.dirty = t.value !== S.built; S.errLine = null; S.hl = null; updateGutter();
    codeNote(S.dirty ? "You are editing: new blocks will be added at the end. ↺ Reset goes back to the blocks." : "");
  });
  t.addEventListener("scroll", () => { $("#gut").scrollTop = t.scrollTop; });
  let tabFree = false;
  t.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); schedule(0); return; }
    if (e.key === "Escape") { tabFree = true; return; }
    if (e.key === "Tab" && !tabFree && !e.shiftKey) {
      e.preventDefault();
      t.setRangeText("    ", t.selectionStart, t.selectionEnd, "end");
      t.dispatchEvent(new Event("input"));
    }
    tabFree = false;
  });
  $("#reset").addEventListener("click", () => { S.hl = null; stepMsg(""); regen(true); codeNote("The script was rebuilt from the blocks."); S.autoPick = true; schedule(0); });
  $("#copy").addEventListener("click", async () => {
    const b = $("#copy"), txt = t.value;
    try { await navigator.clipboard.writeText(txt); } catch (e) { t.select(); document.execCommand("copy"); }
    b.textContent = "Copied ✓"; setTimeout(() => { b.textContent = "Copy"; }, 1400);
  });
  $("#dl").addEventListener("click", () => {
    const head = "# Snake Lab export. Runs in any Python with:  pip install numpy pandas scipy matplotlib\n"
      + "import pandas as pd\n"
      + `df = pd.read_csv("your_data.csv", sep=None, engine="python")   # the table you used here: ${S.dataName.replace(/[\r\n]/g, " ")}\n\n`;
    const blob = new Blob([head + t.value], { type: "text/x-python" });
    const a = h("a", { href: URL.createObjectURL(blob), download: "snake_analysis.py" });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $("#run").addEventListener("click", () => schedule(0));
  $("#toGraph").addEventListener("click", () => $("#cardGraph").scrollIntoView({ behavior: "smooth", block: "start" }));
}
function gotoLine(n) {
  S.errLine = n; updateGutter();
  const t = codeEl(), lines = t.value.split("\n");
  let a = 0; for (let i = 0; i < n - 1; i++) a += lines[i].length + 1;
  t.focus(); t.setSelectionRange(a, a + (lines[n - 1] || "").length);
  scrollCodeTo(n);
}

/* ---------- running ---------- */
function schedule(ms) {
  clearTimeout(S.tm);
  S.tm = setTimeout(() => { S.wantRun = true; pump(); }, ms == null ? 120 : ms);
}
async function pump() {
  if (!S.ready || S.busy || !S.wantRun) return;
  S.wantRun = false;
  await runMain();
  if (S.wantRun) pump();
}
function setRunning(on, text) {
  const b = $("#run"); b.disabled = on || !S.ready; b.textContent = on ? "Running…" : "▶ Run";
  const st = $("#runState"); st.classList.toggle("busy", on); st.textContent = on ? "running…" : text || "";
  $("#fig").classList.toggle("stale", on);
}
async function execute(code) {
  if (!S.ready || S.busy) return null;
  S.busy = true; setRunning(true);
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20)));
  const t0 = performance.now();
  let res;
  try { res = JSON.parse(await py("sk_run", code)); }
  catch (e) { res = { figs: [], stdout: "", warnings: [], error: { type: "PythonError", msg: String(e && e.message || e).trim().split("\n").slice(-1)[0] } }; }
  S.busy = false;
  res.ms = Math.round(performance.now() - t0);
  return res;
}
function consoleText(res) {
  const con = h("span");
  if (res.stdout && res.stdout.trim()) con.append(document.createTextNode(res.stdout.replace(/\s+$/, "")));
  if (res.result && res.result.text) con.append(document.createTextNode((con.textContent ? "\n" : "") + res.result.text));
  for (const w of res.warnings || []) con.append(h("span", { class: "w", text: (con.textContent ? "\n" : "") + "⚠ " + w }));
  return con;
}
function renderErr(box, er, repl) {
  box.replaceChildren(h("div", { class: "sk-err", role: "alert" }, h("b", { text: er.type }), ": " + er.msg + " ",
    er.line && !repl ? h("button", { type: "button", onclick: () => gotoLine(er.line), text: "go to line " + er.line }) : null));
}
function showFig() {
  const img = $("#fig"), tabs = $("#figTabs"), empty = $("#figEmpty");
  const n = S.figs.length;
  img.hidden = !n; empty.hidden = !!n;
  if (!n) {
    empty.textContent = S.steps.length ? "This script draws no graph yet." : S.cols.length ? "Press a block to start." : "Pick data, then press a block.";
    tabs.hidden = true; return;
  }
  S.figIdx = Math.min(Math.max(0, S.figIdx), n - 1);
  img.src = "data:image/png;base64," + S.figs[S.figIdx];
  img.alt = labelOf(S.figIdx);
  tabs.hidden = n < 2;
  tabs.replaceChildren(...S.figs.map((_, i) => h("button", { type: "button", role: "tab", "aria-selected": String(i === S.figIdx), onclick: () => { S.figIdx = i; showFig(); } }, labelOf(i))));
}
function labelOf(i) { return !S.dirty && S.figLabels.length === S.figs.length ? S.figLabels[i] : "Figure " + (i + 1); }
function pickFigure() {
  if (!S.autoPick) return;
  S.autoPick = false;
  if (S.dirty || S.figLabels.length !== S.figs.length) return;
  let i = S.figOwners.indexOf(S.focus);
  if (i < 0) i = S.figOwners.indexOf("points");
  S.figIdx = Math.max(0, i);
}
async function runMain() {
  const code = codeEl().value;
  S.errLine = null;
  const res = await execute(code);
  if (!res) return;
  setRunning(false, res.error ? "" : `done in ${res.ms < 1000 ? res.ms + " ms" : (res.ms / 1000).toFixed(1) + " s"}`);
  S.figs = res.figs || [];
  pickFigure();
  showFig();
  const c = $("#console"), txt = consoleText(res);
  c.replaceChildren(txt); c.hidden = !txt.textContent;
  const eb = $("#err");
  if (res.error) { renderErr(eb, res.error, false); eb.hidden = false; if (res.error.line) { S.errLine = res.error.line; updateGutter(); } }
  else { eb.hidden = true; eb.replaceChildren(); updateGutter(); }
}

/* ---------- reading notes ---------- */
function renderNotes() {
  const box = $("#notes"), badge = $("#learnFor");
  const st = S.steps.find((s) => s.id === S.focus);
  if (!st) { badge.textContent = ""; box.replaceChildren(h("p", { class: "sk-empty", text: "Press a block: here you find how to read its numbers and the words it uses." })); return; }
  const b = blockById(st.id), r = notesFor(st.id, st.variant, S.p, S.cols);
  badge.textContent = b.label + (b.variants ? ": " + b.variants.find((q) => q[0] === st.variant)[1].toLowerCase() : "");
  const ul = h("ul");
  for (const li of r.read) { const e = h("li"); e.innerHTML = li; ul.append(e); }
  const def = h("p", { class: "sk-def", "aria-live": "polite" });
  const words = h("div", { class: "sk-words" }, (r.words || []).map(([w, d]) =>
    h("button", { type: "button", "aria-expanded": "false", onclick: (ev) => {
      const bt = ev.currentTarget, open = bt.getAttribute("aria-expanded") !== "true";
      $$("button", words).forEach((x) => x.setAttribute("aria-expanded", "false"));
      bt.setAttribute("aria-expanded", String(open));
      def.textContent = open ? w + ": " + d : "";
    } }, w)));
  box.replaceChildren(h("h3", { text: "What to look for" }), ul,
    r.words && r.words.length ? h("h3", { text: "Python and statistics words (tap one)" }) : null, r.words && r.words.length ? words : null, def,
    r.watch ? h("p", { class: "sk-watch" }, h("b", { text: "Watch out: " }), r.watch) : null);
}

/* ---------- one-line console ---------- */
function setupRepl() {
  const input = $("#repl");
  $("#replForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = input.value.trim();
    if (!code) return;
    S.hist.push(code); S.hi = S.hist.length; input.value = "";
    const row = h("div", { class: "sk-rl" }, h("p", { class: "sk-echo", text: ">>> " + code }));
    const body = h("div"); row.append(body);
    const log = $("#replLog"); log.append(row);
    while (log.children.length > 20) log.firstChild.remove();
    if (!S.ready) { body.append(h("p", { class: "sk-hint", text: "Python is still starting." })); return; }
    while (S.busy) await new Promise((r) => setTimeout(r, 100));
    const res = await execute(code);
    setRunning(false, $("#runState").textContent);
    if (!res) return;
    const pre = h("pre", { class: "sk-console" }, consoleText(res));
    if (pre.textContent) body.append(pre);
    if (res.error) { const eb = h("div"); renderErr(eb, res.error, true); body.append(eb); }
    if (res.result && res.result.html) { const d = h("div", { class: "sk-tbl", tabindex: "0" }); d.innerHTML = res.result.html; body.append(d); }
    (res.figs || []).forEach((b64, i) => body.append(h("img", { class: "sk-fig", alt: "Figure " + (i + 1), src: "data:image/png;base64," + b64 })));
    row.scrollIntoView({ block: "nearest" });
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" && S.hist.length) { e.preventDefault(); S.hi = Math.max(0, S.hi - 1); input.value = S.hist[S.hi]; }
    else if (e.key === "ArrowDown" && S.hist.length) { e.preventDefault(); S.hi = Math.min(S.hist.length, S.hi + 1); input.value = S.hist[S.hi] || ""; }
  });
  $("#clearSteps").addEventListener("click", () => {
    if (S.dirty) { stepMsg("You edited the code by hand: ↺ Reset rebuilds it, then Clear removes the blocks."); return; }
    S.steps = []; S.focus = null; S.hl = null; stepMsg("");
    afterStepChange([]);
  });
}

/* ---------- start ---------- */
async function restoreOrDefault() {
  const st = store.get();
  if (st.csv) {
    const ex = EXAMPLES.find((x) => x.id === st.ex) || null;
    $("#paste").value = st.csv;
    const ok = await useCsv(st.csv, st.name, ex, { p: st.p, steps: Array.isArray(st.steps) && st.steps.every((s) => s && blockById(s.id)) ? st.steps : null });
    if (ok) return;
  }
  await pickExample(EXAMPLES[0]);
}

function init() {
  renderExamples(); setupData(); setupEditor(); setupRepl();
  setCode("# Python is starting…\n# In a few seconds the script of your blocks appears here.\n");
  boot();
}
init();
