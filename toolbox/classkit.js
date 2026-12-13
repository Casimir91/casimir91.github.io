/* Class Kit: one class list, three tools (Groups, Wheel, Seats).
   Data stay in localStorage ("classkit-v1") on this device only. */
import { readFile, readText, readSheet, analyse, namesFrom } from "./classkit-import.js";
import { pack, unpack, twin, merge } from "./classkit-backup.js";

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KEY = "classkit-v1";
const today = () => new Date().toISOString().slice(0, 10);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- storage ---------- */
let db = (() => {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.classes) return d; } catch (e) {}
  return { classes: {}, current: null, tab: "groups" };
})();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
const uid = (p) => p + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 7);
const C = () => db.classes[db.current] || null;
function newClass(name) {
  const id = uid("c");
  db.classes[id] = {
    id, name, students: [], apart: [], absentDay: today(),
    groups: { mode: "size", n: 4, result: null },
    wheel: { remove: true, sound: true, picked: [] },
    seats: { rows: 5, cols: 3, pair: true, front: true, teacher: false, tap: "swap", map: {}, locked: [], off: [] },
  };
  db.current = id; persist();
  return db.classes[id];
}
const students = () => (C() ? C().students : []);
const present = () => students().filter((s) => !s.absent);
const byId = (id) => students().find((s) => s.id === id);
const nameOf = (id) => (byId(id) || { name: "?" }).name;

/* ---------- random (crypto) ---------- */
function rnd(n) { const a = new Uint32Array(1); crypto.getRandomValues(a); return Math.floor((a[0] / 4294967296) * n); }
function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------- keep apart ---------- */
const pairKey = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
const apartSet = () => new Set((C() ? C().apart : []).filter(([a, b]) => byId(a) && byId(b)).map(([a, b]) => pairKey(a, b)));

/* ---------- toast ---------- */
let toastT;
function toast(msg, ms = 2600) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }

/* =====================================================================
   class bar, presence, tabs
   ===================================================================== */
function renderClassBar() {
  const sel = $("clsSel");
  const ids = Object.keys(db.classes);
  sel.innerHTML = ids.map((id) => `<option value="${id}">${esc(db.classes[id].name)}</option>`).join("")
    + `<option value="__new">＋ New class…</option>`;
  if (db.current) sel.value = db.current; else sel.value = "__new";
  const n = students().length, h = present().length;
  $("namesBtn").textContent = n ? `Names (${n})` : "Names";
  $("hereBtn").textContent = n ? `Here ${h}/${n}` : "Here";
  $("hereBtn").disabled = !n;
  $("clsDel").hidden = !C(); disarmClsDel();
  $("hereChips").innerHTML = students().map((s) => `<button type="button" class="chip${s.absent ? " off" : ""}" data-id="${s.id}" aria-pressed="${!s.absent}">${esc(s.name)}</button>`).join("");
}
$("clsSel").addEventListener("change", (e) => {
  if (e.target.value === "__new") { const c = newClass(`Class ${Object.keys(db.classes).length + 1}`); renderAll(); openNames(true); return; }
  db.current = e.target.value; clearSel(); persist(); renderAll();
});
/* delete the class chosen in the bar: first tap arms the button, second tap deletes */
let clsDelT;
function disarmClsDel() { clearTimeout(clsDelT); const b = $("clsDel"); b.dataset.armed = ""; b.textContent = "🗑"; b.setAttribute("aria-label", "Delete this class"); }
$("clsDel").onclick = () => {
  const c = C(); if (!c) return;
  const b = $("clsDel");
  if (!b.dataset.armed) {
    b.dataset.armed = "1"; b.textContent = "Tap again to delete"; b.setAttribute("aria-label", `Tap again to delete ${c.name}`);
    clearTimeout(clsDelT); clsDelT = setTimeout(disarmClsDel, 4000);
    return;
  }
  const name = c.name;
  delete db.classes[db.current];
  db.current = Object.keys(db.classes)[0] || null;
  persist(); clearSel(); renderAll(); toast(`Class “${name}” deleted`);
};
/* two-tap buttons: the first tap arms the button, the second does it (re-arms by itself after 4 s) */
function twoTap(id, label, armedLabel, action) {
  const b = $(id); let t;
  const disarm = () => { clearTimeout(t); b.dataset.armed = ""; b.textContent = label; };
  b.onclick = () => {
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = armedLabel; clearTimeout(t); t = setTimeout(disarm, 4000); return; }
    disarm(); action();
  };
  b.disarm = disarm;
}
$("namesBtn").onclick = () => { if (!C()) newClass("My class"); openNames(!students().length); };
$("emptyBtn").onclick = () => { if (!C()) newClass("My class"); openNames(true); };
$("hereBtn").onclick = () => {
  const p = $("herePanel"); p.hidden = !p.hidden; $("hereBtn").setAttribute("aria-expanded", String(!p.hidden));
};
$("hereChips").addEventListener("click", (e) => {
  const b = e.target.closest(".chip"); if (!b) return;
  const s = byId(b.dataset.id); s.absent = !s.absent; C().absentDay = today(); persist(); renderAll();
});
$("allHere").onclick = () => { students().forEach((s) => (s.absent = false)); persist(); renderAll(); };

function setTab(tab) {
  db.tab = tab; persist(); clearSel();
  $$(".tabs [role=tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  const has = students().length > 0;
  $("empty").hidden = has;
  $$(".panel").forEach((p) => (p.hidden = !has || p.id !== "p-" + tab));
  if (has && tab === "wheel") sizeWheel();
}
$$(".tabs [role=tab]").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

/* selection for tap-tap moves (groups and seats) */
let sel = null;
function clearSel() { sel = null; $$(".is-sel").forEach((e) => e.classList.remove("is-sel")); }

/* =====================================================================
   names dialog: paste, file, Google Sheet
   ===================================================================== */
let impRows = null, impInfo = null;
function openNames(focusText) {
  const c = C();
  $("clsName").value = c.name;
  $("namesTxt").value = c.students.map((s) => s.name).join("\n");
  $("imp").hidden = true; $("fileIn").value = ""; $("sheetUrl").value = c.sheet || "";
  $("delCls").textContent = "Delete class"; $("delCls").dataset.armed = "";
  namesInfo();
  $("namesDlg").showModal();
  if (focusText) $("namesTxt").focus();
}
const listFromText = () => $("namesTxt").value.split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
function namesInfo() {
  const list = listFromText();
  const seen = new Map(); list.forEach((n) => seen.set(n.toLowerCase(), (seen.get(n.toLowerCase()) || 0) + 1));
  const dup = [...seen].filter(([, k]) => k > 1).map(([n]) => list.find((x) => x.toLowerCase() === n));
  $("namesInfo").innerHTML = `${list.length} name${list.length === 1 ? "" : "s"}` + (dup.length ? ` · <span class="warn">same name twice: ${esc(dup.join(", "))} (add an initial)</span>` : "");
}
$("namesTxt").addEventListener("input", namesInfo);
$("namesTxt").addEventListener("paste", (e) => {           // a block of spreadsheet cells: choose the column
  const t = e.clipboardData.getData("text");
  if (!t.includes("\t")) return;
  e.preventDefault();
  showImport(readText(t), "pasted cells");
});
$("fileIn").addEventListener("change", async () => {
  const f = $("fileIn").files[0]; if (!f) return;
  try { showImport(await readFile(f), f.name); } catch (err) { toast(err.message, 5000); }
  $("fileIn").value = "";
});
$("sheetBtn").onclick = async () => {
  const url = $("sheetUrl").value.trim(); if (!url) { $("sheetUrl").focus(); return; }
  $("sheetBtn").disabled = true; $("sheetBtn").textContent = "…";
  try { const rows = await readSheet(url); C().sheet = url; showImport(rows, "the Google Sheet"); }
  catch (err) { toast(err.message, 6000); }
  $("sheetBtn").disabled = false; $("sheetBtn").textContent = "Load";
};
function showImport(rows, from) {
  impInfo = analyse(rows); impRows = impInfo.rows;
  if (!impInfo.cols.length) { toast("No names found in " + from, 4000); return; }
  const letter = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
  $("impCol").innerHTML = impInfo.cols.map((c) => `<option value="${c.index}">${letter(c.index)}${c.header ? " · " + esc(c.header) : ""} — ${esc(c.sample.slice(c.header ? 1 : 0, 3).join(", "))}</option>`).join("");
  $("impCol").value = String(impInfo.best);
  $("impHead").checked = impInfo.header;
  $("impKeep").value = "all";
  $("imp").dataset.from = from;
  $("imp").hidden = false;
  impPreview();
  $("imp").scrollIntoView({ block: "nearest" });
}
const impNames = () => namesFrom(impRows, +$("impCol").value, { header: $("impHead").checked, keep: $("impKeep").value });
function impPreview() {
  const n = impNames();
  $("impPrev").textContent = `From ${$("imp").dataset.from}: ${n.length} name${n.length === 1 ? "" : "s"} — ${n.slice(0, 6).join(", ")}${n.length > 6 ? ", …" : ""}`;
}
["impCol", "impHead", "impKeep"].forEach((id) => $(id).addEventListener("change", impPreview));
$("impUse").onclick = () => { $("namesTxt").value = impNames().join("\n"); $("imp").hidden = true; namesInfo(); };
$("impAdd").onclick = () => { const cur = listFromText(); $("namesTxt").value = [...cur, ...impNames()].join("\n"); $("imp").hidden = true; namesInfo(); };
$("impNo").onclick = () => { $("imp").hidden = true; };
$("namesCancel").onclick = () => { $("namesDlg").close(); if (!students().length && Object.keys(db.classes).length) renderAll(); };
$("namesForm").addEventListener("submit", (e) => {
  if (e.submitter && e.submitter.id !== "namesSave") return;
  const c = C();
  c.name = $("clsName").value.trim() || c.name;
  const list = listFromText();
  const old = [...c.students]; const used = new Set();
  c.students = list.map((name) => {                          // keep the same id for a name already there
    const o = old.find((s) => !used.has(s.id) && s.name === name);
    if (o) { used.add(o.id); return o; }
    return { id: uid("s"), name, absent: false };
  });
  persist(); clearSel(); renderAll();
});
$("delCls").onclick = () => {
  const b = $("delCls");
  if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Tap again to delete"; return; }
  delete db.classes[db.current];
  db.current = Object.keys(db.classes)[0] || null;
  persist(); $("namesDlg").close(); renderAll();
};

/* ---------- keep apart dialog ---------- */
$$(".rulesBtn").forEach((b) => (b.onclick = () => { renderRules(); $("rulesDlg").showModal(); }));
function renderRules() {
  const c = C();
  c.apart = c.apart.filter(([a, b]) => byId(a) && byId(b));
  $("rulesList").innerHTML = c.apart.length
    ? c.apart.map(([a, b], i) => `<li><span>${esc(nameOf(a))} ⟷ ${esc(nameOf(b))}</span><button type="button" data-i="${i}" aria-label="Remove this pair">×</button></li>`).join("")
    : `<li class="note" style="border:0">No pairs yet.</li>`;
  const opts = students().map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  $("ruleA").innerHTML = opts; $("ruleB").innerHTML = opts;
  if (students()[1]) $("ruleB").value = students()[1].id;
  $$(".rulesBtn").forEach((b) => (b.textContent = c.apart.length ? `Separate pairs (${c.apart.length})` : "Separate pairs"));
}
$("rulesList").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-i]"); if (!b) return;
  C().apart.splice(+b.dataset.i, 1); persist(); renderRules();
});
$("ruleAdd").onclick = () => {
  const a = $("ruleA").value, b = $("ruleB").value;
  if (!a || !b || a === b) { toast("Choose two different students"); return; }
  if (apartSet().has(pairKey(a, b))) return;
  C().apart.push([a, b]); persist(); renderRules();
};

/* =====================================================================
   GROUPS
   ===================================================================== */
const G = () => C().groups;
function groupCount(n) {
  const g = G();
  return g.mode === "size" ? Math.max(1, Math.round(n / Math.max(1, g.n))) : Math.max(1, Math.min(g.n, n));
}
function deal(ids, g) {
  const base = Math.floor(ids.length / g), extra = ids.length % g, out = [];
  let p = 0;
  for (let i = 0; i < g; i++) { const k = base + (i < extra ? 1 : 0); out.push(ids.slice(p, p + k)); p += k; }
  return out;
}
function groupBad(groups, ap) {
  if (!ap.size) return 0;
  let bad = 0;
  for (const g of groups) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (ap.has(pairKey(g[i], g[j]))) bad++;
  return bad;
}
function makeGroups() {
  const ids = present().map((s) => s.id);
  if (!ids.length) { toast("Nobody is here: check the list of who is absent"); return; }
  const g = groupCount(ids.length), ap = apartSet();
  let best = null, bestBad = Infinity;
  for (let t = 0; t < (ap.size ? 4000 : 1); t++) {
    const groups = deal(shuffle(ids), g), bad = groupBad(groups, ap);
    if (bad < bestBad) { best = groups; bestBad = bad; if (!bad) break; }
  }
  G().result = best; persist(); clearSel();
  renderGroups(true);
  if (bestBad) toast(`Couldn't keep every pair apart (${bestBad} left together)`, 4000);
}
function groupsInfo() {
  const n = present().length, g = groupCount(n);
  if (!n) return "";
  const base = Math.floor(n / g), extra = n % g;
  const sizes = extra ? `${extra} of ${base + 1} and ${g - extra} of ${base}` : `${g} of ${base}`;
  return `${n} here → ${g} group${g === 1 ? "" : "s"}: ${g === 1 ? "everyone together" : sizes}`;
}
function renderGroups(anim = false) {
  const g = G();
  $$("[data-gmode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.gmode === g.mode)));
  $("gN").textContent = g.n;
  $("gInfo").textContent = groupsInfo();
  $("gReset").disabled = !g.result; $("gReset").disarm && $("gReset").disarm();
  const out = $("groups");
  if (!g.result) { out.innerHTML = `<p class="note">Choose the size and press <b>Make groups</b>.</p>`; $("gHint").textContent = ""; return; }
  const res = g.result.map((grp) => grp.filter((id) => byId(id)));
  const placed = new Set(res.flat());
  const loose = present().filter((s) => !placed.has(s.id));
  out.innerHTML = res.map((grp, gi) => `
    <div class="gcard" data-g="${gi}" style="${anim ? `--i:${gi}` : "animation:none"}">
      <h3>Group ${gi + 1} <span>${grp.length}</span></h3>
      <ul>${grp.map((id, i) => `<li><button type="button" class="gname${byId(id).absent ? " absent" : ""}" data-g="${gi}" data-i="${i}" data-id="${id}">${esc(nameOf(id))}</button></li>`).join("")}</ul>
    </div>`).join("")
    + (loose.length ? `<div class="tray" data-g="-1"><p class="note">Not in a group yet (new names or back today): tap one, then a group.</p>${loose.map((s) => `<button type="button" class="gname" data-g="-1" data-id="${s.id}">${esc(s.name)}</button>`).join("")}</div>` : "");
  $("gHint").textContent = "Tap a name, then another name to swap them, or a group to move it there.";
}
$$("[data-gmode]").forEach((b) => (b.onclick = () => {
  const g = G(); if (g.mode === b.dataset.gmode) return;
  const n = present().length || 1;
  g.n = b.dataset.gmode === "count" ? groupCount(n) : Math.max(2, Math.round(n / Math.max(1, groupCount(n))));
  g.mode = b.dataset.gmode; persist(); renderGroups();
}));
const stepN = (d) => { const g = G(); g.n = Math.max(1, Math.min(40, g.n + d)); persist(); renderGroups(); };
twoTap("gReset", "↺ Reset", "Tap again to reset", () => { G().result = null; persist(); clearSel(); renderGroups(); toast("Groups cleared: make new ones"); });
$("gMinus").onclick = () => stepN(-1);
$("gPlus").onclick = () => stepN(1);
$("gMake").onclick = makeGroups;
$("groups").addEventListener("click", (e) => {
  const nameBtn = e.target.closest(".gname"), card = e.target.closest("[data-g]");
  if (!card) return;
  const res = G().result;
  if (nameBtn) {
    const id = nameBtn.dataset.id;
    if (!sel) { sel = { id }; nameBtn.classList.add("is-sel"); return; }
    if (sel.id === id) { clearSel(); return; }
    // swap two names (one of them may be in the tray)
    const where = (x) => { for (let gi = 0; gi < res.length; gi++) { const i = res[gi].indexOf(x); if (i >= 0) return [gi, i]; } return null; };
    const a = where(sel.id), b = where(id);
    if (a && b) [res[a[0]][a[1]], res[b[0]][b[1]]] = [res[b[0]][b[1]], res[a[0]][a[1]]];
    else if (a && !b) res[a[0]][a[1]] = id;
    else if (!a && b) res[b[0]][b[1]] = sel.id;
    clearSel(); persist(); renderGroups(); return;
  }
  // tap on a group card: move the selected name there
  const gi = +card.dataset.g;
  if (!sel || gi < 0) return;
  res.forEach((grp) => { const i = grp.indexOf(sel.id); if (i >= 0) grp.splice(i, 1); });
  res[gi].push(sel.id);
  clearSel(); persist(); renderGroups();
});
$("gCopy").onclick = async () => {
  const res = G().result; if (!res) return;
  const text = `${C().name}\n` + res.map((grp, i) => `Group ${i + 1}: ${grp.filter(byId).map(nameOf).join(", ")}`).join("\n");
  try { await navigator.clipboard.writeText(text); toast("Groups copied: paste them in a chat or a document"); }
  catch (e) { toast("Copy not allowed here"); }
};

/* =====================================================================
   WHEEL
   ===================================================================== */
const W = () => C().wheel;
const cv = $("wheel"), ctx = cv.getContext("2d");
let angle = 0, spinning = false, pool = [], audio = null;
const TAU = Math.PI * 2;
const mod = (a, m) => ((a % m) + m) % m;
function wheelPool() { const w = W(); return present().filter((s) => !(w.remove && w.picked.includes(s.id))); }
function colors() {                                     // the wheel follows the theme (toolbox.css --t-*)
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  return { seg: [[v("--t-acc"), v("--t-on")], [v("--t-pv"), v("--t-fg")], [v("--t-fn"), v("--t-fg")]], rim: v("--t-fg"), line: v("--t-bg") };
}
function sizeWheel() {
  const wrap = $("wheelWrap"), r = wrap.getBoundingClientRect();
  if (!r.width) return;
  const dpr = Math.min(devicePixelRatio || 1, 3);
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.width * dpr);
  drawWheel();
}
function drawWheel() {
  const S = cv.width; if (!S) return;
  const R = S / 2 - S * 0.012, cx = S / 2, cy = S / 2;
  const n = pool.length, col = colors();
  ctx.clearRect(0, 0, S, S);
  if (!n) {
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = col.seg[1][0]; ctx.fill();
    ctx.lineWidth = S * 0.012; ctx.strokeStyle = col.rim; ctx.stroke(); return;
  }
  const span = TAU / n;
  for (let i = 0; i < n; i++) {
    let ci = i % 3; if (n > 1 && i === n - 1 && ci === 0) ci = 1;   // the last slice never matches the first
    if (n === 2) ci = i === 0 ? 0 : 1;
    const a0 = angle + i * span, a1 = a0 + span;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath();
    ctx.fillStyle = col.seg[ci][0]; ctx.fill();
    if (n > 1) { ctx.lineWidth = Math.max(1, S * 0.003); ctx.strokeStyle = col.line; ctx.stroke(); }
    // name, along the radius, near the rim
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a0 + span / 2);
    const maxW = R * 0.66;
    let fs = Math.min(S * 0.06, R * span * 0.62, S * 0.075);
    fs = Math.max(fs, S * 0.018);
    ctx.font = `600 ${fs}px Roboto, system-ui, sans-serif`;
    let label = pool[i].name;
    while (ctx.measureText(label).width > maxW && label.length > 2) label = label.slice(0, -2) + "…";
    ctx.fillStyle = col.seg[ci][1]; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillText(label, R * 0.93, 0);
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = S * 0.012; ctx.strokeStyle = col.rim; ctx.stroke();
}
const indexAt = (a) => Math.floor(mod(-Math.PI / 2 - a, TAU) / (TAU / pool.length));
function sound(kind) {
  if (!W().sound || !audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  if (kind === "tick") { o.type = "triangle"; o.frequency.value = 1500; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03); o.start(t); o.stop(t + 0.035); }
  else { o.type = "sine"; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(990, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); o.start(t); o.stop(t + 0.62); }
  o.connect(g).connect(audio.destination);
}
function renderWheel() {
  const w = W();
  if (!spinning) { pool = wheelPool(); drawWheel(); }
  $("wRemove").setAttribute("aria-pressed", String(w.remove));
  $("wSound").setAttribute("aria-pressed", String(w.sound));
  const picked = w.picked.filter(byId);
  $("picked").innerHTML = picked.length
    ? `<span>Picked:</span>${picked.map((id) => `<span class="p">${esc(nameOf(id))}</span>`).join("")}<button type="button" id="wReset">Start again</button>`
    : `<span>${pool.length} on the wheel</span>`;
  const r = $("wReset"); if (r) r.onclick = () => { W().picked = []; persist(); $("pick").hidden = true; renderWheel(); };
}
function spin() {
  if (spinning) return;
  $("pick").hidden = true;
  pool = wheelPool(); drawWheel();
  if (!pool.length) { toast(present().length ? "Everyone has been picked: press Start again" : "Nobody is here"); return; }
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (audio && audio.state === "suspended") audio.resume();
  const n = pool.length, span = TAU / n, t = rnd(n), u = 0.15 + rnd(1000) / 1000 * 0.7;
  const turns = reduced() ? 1 : 5 + rnd(3);
  const A0 = -Math.PI / 2 - (t + u) * span;
  const k = Math.ceil((angle + TAU * turns - A0) / TAU);
  const from = angle, to = A0 + TAU * k, dur = reduced() ? 900 : 4600 + rnd(1200);
  const start = performance.now(); let last = indexAt(angle);
  spinning = true; $("spin").disabled = true;
  const ptr = $("pointer");
  const frame = (now) => {
    const x = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - x, 4);
    angle = from + (to - from) * e; drawWheel();
    const i = indexAt(angle);
    if (i !== last) { last = i; sound("tick"); ptr.classList.add("flick"); setTimeout(() => ptr.classList.remove("flick"), 50); }
    if (x < 1) { requestAnimationFrame(frame); return; }
    spinning = false; $("spin").disabled = false; angle = mod(angle, TAU);
    const s = pool[indexAt(angle)];
    W().picked = W().picked.filter((id) => id !== s.id).concat(s.id); persist();
    $("pickName").textContent = s.name;
    $("pickSub").textContent = W().remove ? "tap to continue · removed from the wheel" : "tap to continue";
    $("pick").hidden = false;
    sound("win");
    if (navigator.vibrate) try { navigator.vibrate(40); } catch (err) {}
    renderPickedOnly();
  };
  requestAnimationFrame(frame);
}
function renderPickedOnly() { const keep = pool; renderWheel(); pool = keep; drawWheel(); }  // the wheel changes only after the card is closed
$("spin").onclick = spin;
$("hub").onclick = spin;
$("pick").onclick = () => { $("pick").hidden = true; renderWheel(); };
$("wRemove").onclick = () => { W().remove = !W().remove; persist(); renderWheel(); };
$("wSound").onclick = () => { W().sound = !W().sound; persist(); renderWheel(); };
document.addEventListener("keydown", (e) => {
  if (db.tab !== "wheel" || e.target.closest("input, textarea, select, dialog")) return;
  if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); if (!$("pick").hidden && !spinning) { $("pick").hidden = true; renderWheel(); } else spin(); }
});
new ResizeObserver(() => { if (db.tab === "wheel") sizeWheel(); }).observe($("wheelWrap"));
new MutationObserver(() => drawWheel()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-theme"] });

/* =====================================================================
   SEATS: rows x columns of desk groups; each group has 1-4 desks (one student per desk)
   ===================================================================== */
const MAXG = 4;
const S = () => {
  const s = C().seats;
  if (!Array.isArray(s.sizes)) {                       // older plans: rows x cols (or a "formation") with single/pair desks
    const per = s.pair === false ? 1 : 2;
    const layout = Array.isArray(s.layout) ? s.layout : Array(s.rows || 5).fill(s.cols || 3);
    s.rows = layout.length; s.cols = Math.max(1, ...layout);
    s.sizes = layout.map(() => Array(s.cols).fill(per));
    delete s.layout; delete s.pair;
  }
  if (!s.desk) s.desk = "right";                         // teacher's desk beside the board, as seen from the class
  if (!s.print) s.print = { head: true, headTxt: "", board: true, empty: true, color: "none", swatch: 0, land: false, size: "M" };
  return s;
};
function fitSizes() {                                   // keep sizes[][] as big as rows x cols
  const s = S();
  const last = s.sizes.length ? s.sizes[s.sizes.length - 1] : [];
  while (s.sizes.length < s.rows) s.sizes.push(Array.from({ length: s.cols }, (_, c) => last[c] || last[last.length - 1] || 2));
  s.sizes.length = s.rows;
  s.sizes = s.sizes.map((row) => { const r = row.slice(0, s.cols); while (r.length < s.cols) r.push(r[r.length - 1] || 2); return r; });
}
const skey = (r, c, k) => `${r}.${c}.${k}`;
const lanes = () => { const s = S(); return [...Array(s.cols).keys()].map((c) => Math.max(1, ...s.sizes.map((row) => row[c] || 1))); };
function seatKeys() {                                   // reading order: front row first, left to right
  const s = S(), out = [];
  for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) for (let k = 0; k < s.sizes[r][c]; k++) out.push(skey(r, c, k));
  return out;
}
const pos = (key) => {                                   // x in desk widths: each column is a lane, a shorter group sits in its middle
  const [r, c, k] = key.split(".").map(Number);
  const L = lanes(); let x0 = 0; for (let i = 0; i < c; i++) x0 += L[i];
  return { x: x0 + (L[c] - S().sizes[r][c]) / 2 + k, y: r, c };
};
function near(a, b) {
  const p = pos(a), q = pos(b);
  return (p.y === q.y && Math.abs(p.x - q.x) <= 1) || (Math.abs(p.y - q.y) === 1 && Math.abs(p.x - q.x) < 1);
}
function seatBad(map, ap) {
  if (!ap.size) return 0;
  const where = {}; for (const [k, id] of Object.entries(map)) where[id] = k;
  let bad = 0;
  for (const key of ap) { const [a, b] = key.split("|"); if (where[a] && where[b] && near(where[a], where[b])) bad++; }
  return bad;
}
function tidySeats() {                                   // drop seats that no longer exist and names no longer in the class
  const s = S(), keys = new Set(seatKeys());
  for (const k of Object.keys(s.map)) if (!keys.has(k) || !byId(s.map[k]) || s.off.includes(k)) delete s.map[k];
  s.locked = s.locked.filter((k) => keys.has(k));
  s.off = s.off.filter((k) => keys.has(k));
}
function shuffleSeats() {
  const s = S(); tidySeats();
  const usable = seatKeys().filter((k) => !s.off.includes(k));
  const lockedKeys = s.locked.filter((k) => s.map[k]);
  const lockedIds = new Set(lockedKeys.map((k) => s.map[k]));
  const ids = students().map((x) => x.id).filter((id) => !lockedIds.has(id));
  let free = usable.filter((k) => !lockedKeys.includes(k));
  if (!s.front) free = shuffle(free);
  const target = free.slice(0, ids.length);
  const ap = apartSet();
  let best = null, bestBad = Infinity;
  for (let t = 0; t < (ap.size ? 4000 : 1); t++) {
    const order = shuffle(ids), map = {};
    lockedKeys.forEach((k) => (map[k] = s.map[k]));
    target.forEach((k, i) => (map[k] = order[i]));
    const bad = seatBad(map, ap);
    if (bad < bestBad) { best = map; bestBad = bad; if (!bad) break; }
  }
  s.map = best; persist(); clearSel(); renderSeats(true);
  const left = ids.length - target.length;
  if (left > 0) toast(`${left} student${left === 1 ? "" : "s"} without a seat: add a row, a column or a desk (Desks ±)`, 4000);
  else if (bestBad) toast(`Couldn't keep every pair apart (${bestBad} still next to each other)`, 4000);
}
const LOCK = '<svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="currentColor"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
function renderSeats(anim = false) {
  const s = S(); fitSizes(); tidySeats();
  $("sRows").textContent = s.rows; $("sCols").textContent = s.cols;
  $$("[data-tap]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tap === s.tap)));
  $("sFront").setAttribute("aria-pressed", String(s.front));
  $("sReset").disabled = !Object.keys(s.map).length && !s.locked.length; $("sReset").disarm && $("sReset").disarm();
  $("sView").setAttribute("aria-pressed", String(s.teacher));
  $$("[data-td]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.td === s.desk)));
  const seated = new Set(Object.values(s.map));
  const loose = students().filter((x) => !seated.has(x.id));
  const nSeats = seatKeys().filter((k) => !s.off.includes(k)).length;
  $("sHint").textContent = {
    swap: "Tap a student, then another seat to swap or move. ",
    desks: "Use − and + on each group to choose how many desks it has (1 to 4). ",
    lock: "Tap a seat to lock it: Shuffle won't move who sits there. ",
    off: "Tap a seat to remove it (broken desk, no chair) or bring it back. ",
  }[s.tap] + `${students().length} students · ${nSeats} seats`;
  const L = lanes(), tot = L.reduce((a, b) => a + b, 0);
  const rows = [...Array(s.rows).keys()], cols = [...Array(s.cols).keys()];
  if (s.teacher) { rows.reverse(); cols.reverse(); }
  const edit = s.tap === "desks";
  let i = 0;
  const cells = rows.map((r) => cols.map((c) => {
    const n = s.sizes[r][c], ks = [...Array(n).keys()]; if (s.teacher) ks.reverse();
    const seats = ks.map((k) => {
      const key = skey(r, c, k), id = s.map[key], st = id && byId(id), off = s.off.includes(key), locked = s.locked.includes(key);
      const cls = ["seat", off ? "off" : "", !st && !off ? "empty" : "", locked ? "locked" : "", st && st.absent ? "absent" : ""].join(" ");
      const label = off ? "×" : st ? esc(st.name) : "";
      return `<button type="button" class="${cls}" data-key="${key}" style="${anim ? `--i:${i++}` : "animation:none"}" aria-label="${off ? "No seat" : st ? esc(st.name) : "Empty seat"}${locked ? ", locked" : ""}">${label}${locked ? LOCK : ""}</button>`;
    }).join("");
    const ctl = edit ? `<div class="deskctl" role="group" aria-label="Desks in this group"><button type="button" data-gs="${r}.${c}" data-d="-1" aria-label="One desk less"${n <= 1 ? " disabled" : ""}>−</button><output>${n}</output><button type="button" data-gs="${r}.${c}" data-d="1" aria-label="One desk more"${n >= MAXG ? " disabled" : ""}>+</button></div>` : "";
    return `<div class="cell">${ctl}<div class="desk" data-row="${r}" style="--w:${(n / L[c]) * 100}%">${seats}</div></div>`;
  }).join("")).join("");
  const lanesCss = (s.teacher ? [...L].reverse() : L).map((w) => `minmax(0, ${w}fr)`).join(" ");
  // front of the room: board and the teacher's desk (left / right as seen from the class; mirrored in the teacher's view)
  const tdesk = `<div class="tdesk" aria-label="Teacher's desk">Teacher</div>`;
  const side = s.desk === "none" ? "" : s.teacher ? (s.desk === "left" ? "right" : "left") : s.desk;
  const board = `<div class="front${s.teacher ? " back" : ""}">${side === "left" ? tdesk : '<span class="tgap"></span>'}<div class="board">Board · LIM</div>${side === "right" ? tdesk : '<span class="tgap"></span>'}</div>`;
  $("seats").innerHTML = (s.teacher ? "" : board)
    + `<div class="room" style="--tot:${tot};--lanes:${lanesCss}">${cells}</div>`
    + (s.teacher ? board : "")
    + (loose.length ? `<div class="tray"><p class="note">Without a seat: tap one, then a seat${Object.keys(s.map).length ? "" : " — or press Shuffle"}.</p>${loose.map((x) => `<button type="button" class="gname${x.absent ? " absent" : ""}" data-id="${x.id}">${esc(x.name)}</button>`).join("")}</div>` : "");
}
$("seats").addEventListener("click", (e) => {
  const s = S();
  const gs = e.target.closest("[data-gs]");
  if (gs) {
    const [r, c] = gs.dataset.gs.split(".").map(Number);
    s.sizes[r][c] = Math.max(1, Math.min(MAXG, s.sizes[r][c] + +gs.dataset.d));
    persist(); renderSeats(); return;
  }
  const seat = e.target.closest(".seat"), loose = e.target.closest(".tray .gname");
  if (loose) {
    if (sel && sel.id === loose.dataset.id) { clearSel(); return; }
    clearSel(); sel = { id: loose.dataset.id }; loose.classList.add("is-sel"); return;
  }
  if (!seat) return;
  const key = seat.dataset.key;
  if (s.tap === "lock") {
    s.locked = s.locked.includes(key) ? s.locked.filter((k) => k !== key) : s.locked.concat(key);
    persist(); renderSeats(); return;
  }
  if (s.tap === "desks") return;
  if (s.tap === "off") {
    if (s.off.includes(key)) s.off = s.off.filter((k) => k !== key);
    else { s.off.push(key); delete s.map[key]; s.locked = s.locked.filter((k) => k !== key); }
    persist(); renderSeats(); return;
  }
  if (s.off.includes(key)) return;
  if (!sel) { if (!s.map[key]) return; sel = { key }; seat.classList.add("is-sel"); return; }
  if (sel.key === key) { clearSel(); return; }
  if (sel.key) { const a = s.map[sel.key], b = s.map[key]; if (b) s.map[sel.key] = b; else delete s.map[sel.key]; s.map[key] = a; }
  else if (sel.id) s.map[key] = sel.id;                 // from the tray: whoever sat there goes to the tray
  clearSel(); persist(); renderSeats();
});
$$("[data-sd]").forEach((b) => (b.onclick = () => {
  const s = S(), f = b.dataset.sd, max = f === "rows" ? 10 : 6;
  s[f] = Math.max(1, Math.min(max, s[f] + +b.dataset.d)); fitSizes(); persist(); renderSeats();
}));
twoTap("sReset", "↺ Reset", "Tap again to reset", () => { const s = S(); s.map = {}; s.locked = []; persist(); clearSel(); renderSeats(); toast("Seats cleared: press Shuffle for a new plan"); });
$$("[data-tap]").forEach((b) => (b.onclick = () => { S().tap = b.dataset.tap; clearSel(); persist(); renderSeats(); }));
$("sFront").onclick = () => { S().front = !S().front; persist(); renderSeats(); };
$("sView").onclick = () => { S().teacher = !S().teacher; persist(); renderSeats(); };
$$("[data-td]").forEach((b) => (b.onclick = () => { S().desk = b.dataset.td; persist(); renderSeats(); }));
$("sShuffle").onclick = shuffleSeats;

/* =====================================================================
   print (with options), full screen
   ===================================================================== */
const SWATCHES = ["#d9f99d", "#bfe3d0", "#ffe0a3", "#ffc4b8", "#c9d3ff", "#e3c9f2", "#d6d3cc"];
let printPanel = null;
const P = () => S().print;
function defaultTitle(panel) { return `${C().name} · ${panel.id === "p-seats" ? "Seating plan" : "Groups"} · ${new Date().toLocaleDateString()}`; }
function renderPrintDlg() {
  const p = P(), seats = printPanel.id === "p-seats";
  $$("#printDlg .seat-only").forEach((e) => (e.hidden = !seats));
  $("pHead").checked = p.head;
  $("pHeadTxt").value = p.headTxt || defaultTitle(printPanel);
  $("pHeadTxt").disabled = !p.head;
  $("pBoard").checked = p.board; $("pEmpty").checked = p.empty;
  $$("[data-pc]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pc === p.color)));
  $$("[data-pl]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.pl === (p.land ? 1 : 0))));
  $$("[data-ps]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ps === p.size)));
  $("pSwatches").hidden = p.color !== "one";
  $("pSwatches").innerHTML = SWATCHES.map((c, i) => `<button type="button" data-sw="${i}" style="--sw:${c}" aria-label="Colour ${i + 1}" aria-pressed="${i === p.swatch}"></button>`).join("");
}
$$(".printBtn").forEach((b) => (b.onclick = () => { printPanel = b.closest(".panel"); renderPrintDlg(); $("printDlg").showModal(); }));
$("pHead").onchange = () => { P().head = $("pHead").checked; persist(); renderPrintDlg(); };
$("pHeadTxt").oninput = () => { const t = $("pHeadTxt").value.trim(); P().headTxt = t === defaultTitle(printPanel) ? "" : t; persist(); };
$("pBoard").onchange = () => { P().board = $("pBoard").checked; persist(); };
$("pEmpty").onchange = () => { P().empty = $("pEmpty").checked; persist(); };
$$("[data-pc]").forEach((b) => (b.onclick = () => { P().color = b.dataset.pc; persist(); renderPrintDlg(); }));
$$("[data-pl]").forEach((b) => (b.onclick = () => { P().land = b.dataset.pl === "1"; persist(); renderPrintDlg(); }));
$$("[data-ps]").forEach((b) => (b.onclick = () => { P().size = b.dataset.ps; persist(); renderPrintDlg(); }));
$("pSwatches").addEventListener("click", (e) => { const b = e.target.closest("[data-sw]"); if (!b) return; P().swatch = +b.dataset.sw; persist(); renderPrintDlg(); });
$("pCancel").onclick = () => $("printDlg").close();
function preparePrint() {
  const p = P(), body = document.body;
  $$(".panel").forEach((x) => x.classList.toggle("printing", x === printPanel));
  $("printHead").textContent = (p.headTxt || defaultTitle(printPanel));
  body.classList.toggle("p-nohead", !p.head);
  body.classList.toggle("p-noboard", !p.board);
  body.classList.toggle("p-noempty", !p.empty);
  ["S", "M", "L"].forEach((z) => body.classList.toggle("p-" + z, p.size === z));
  $$("#seats .desk").forEach((d) => {
    const c = p.color === "one" ? SWATCHES[p.swatch] : p.color === "row" ? SWATCHES[+d.dataset.row % SWATCHES.length] : "";
    if (c) d.style.setProperty("--dc", c); else d.style.removeProperty("--dc");
  });
  $("pageCss").textContent = `@page { size: A4 ${p.land ? "landscape" : "portrait"}; margin: 12mm; }`;
}
function cleanPrint() {
  $$("#seats .desk").forEach((d) => d.style.removeProperty("--dc"));
  document.body.classList.remove("p-nohead", "p-noboard", "p-noempty", "p-S", "p-M", "p-L");
}
$("printForm").addEventListener("submit", (e) => {
  if (e.submitter && e.submitter.id !== "pGo") return;
  preparePrint();
  setTimeout(() => { window.print(); }, 60);            // after the dialog has closed
});
addEventListener("afterprint", cleanPrint);
const de = document.documentElement;
if (document.fullscreenEnabled || document.webkitFullscreenEnabled) $$(".fsBtn").forEach((b) => {
  b.hidden = false; b.title = "Full screen (whiteboard)"; b.setAttribute("aria-label", "Full screen");
  b.onclick = () => {
    const el = b.closest(".panel");
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
  };
});

/* =====================================================================
   first steps: animated tutorial in a dialog (opens by itself the first time)
   ===================================================================== */
function openTour() {
  $("tourFrame").src = "classkit-tour.html";
  $("tourDlg").showModal();
  try { localStorage.setItem("classkit-tour-seen", "1"); } catch (e) {}
}
function closeTour() { $("tourDlg").close(); }
$("tourBtn").onclick = openTour;
$("tourX").onclick = closeTour;
$("tourDlg").addEventListener("close", () => { $("tourFrame").src = "about:blank"; });
$("tourDlg").addEventListener("click", (e) => { if (e.target === $("tourDlg")) closeTour(); });   // click outside the animation
{ let seen = ""; try { seen = localStorage.getItem("classkit-tour-seen") || ""; } catch (e) {}
  if (!seen) setTimeout(openTour, 700); }

/* =====================================================================
   backup: classes to a .json file and back
   ===================================================================== */
let bkList = null;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function openBackup() {
  bkList = null; $("bkFound").hidden = true; $("bkFile").value = "";
  const n = Object.keys(db.classes).length;
  $("bkExport").hidden = !n;
  $("bkAll").textContent = `Export all classes (${n})`;
  $("bkOne").hidden = n < 2 || !C();
  if (C()) $("bkOne").textContent = `Export only “${C().name}”`;
  $("backupDlg").showModal();
}
async function saveBackup(classes, label) {
  const safe = label.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "classes";
  const name = `classkit-${safe}-${today()}.json`;
  const file = new File([pack(classes)], name, { type: "application/json" });
  if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {      // iPhone/iPad: "Save to Files", AirDrop, mail
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  $("backupDlg").close(); toast(`Saved ${name}`, 4000);
}
$("backupBtn").onclick = openBackup;
$("restoreBtn").onclick = () => { openBackup(); $("bkFile").click(); };
$("bkAll").onclick = () => saveBackup(db.classes, "all");
$("bkOne").onclick = () => saveBackup({ [db.current]: C() }, C().name);
$("bkPick").onclick = () => $("bkFile").click();
$("bkFile").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  e.target.value = "";
  try {
    if (f.size > 2e6) throw new Error("This file is too big for a Class Kit backup");
    bkList = unpack(await f.text(), uid);
  } catch (err) { bkList = null; $("bkList").textContent = err.message; $("bkAdd").hidden = true; $("bkReplace").hidden = true; $("bkFound").hidden = false; return; }
  $("bkAdd").hidden = false;
  const here = bkList.filter((c) => twin(db.classes, c)).length;
  $("bkList").innerHTML = "In this file: " + bkList.map((c) => `<b>${esc(c.name)}</b> (${c.students.length} name${c.students.length === 1 ? "" : "s"}${twin(db.classes, c) ? ", already here" : ""})`).join(", ");
  $("bkAdd").textContent = here ? "Keep both" : "Import";
  $("bkReplace").hidden = !here;
  $("bkFound").hidden = false;
});
function doImport(replace) {
  if (!bkList) return;
  const ids = merge(db.classes, bkList, replace, uid);
  db.current = ids[0]; bkList = null; persist(); clearSel();
  $("backupDlg").close(); renderAll();
  toast(`${ids.length} class${ids.length === 1 ? "" : "es"} imported`);
}
$("bkAdd").onclick = () => doImport(false);
$("bkReplace").onclick = () => doImport(true);
/* =====================================================================
   start
   ===================================================================== */
function renderAll() {
  if (db.current && !db.classes[db.current]) db.current = Object.keys(db.classes)[0] || null;
  const c = C();
  if (c && c.absentDay !== today()) { c.students.forEach((s) => (s.absent = false)); c.absentDay = today(); persist(); }   // a new day: everyone is back
  renderClassBar();
  if (c) { renderRules(); renderGroups(); renderWheel(); renderSeats(); }
  setTab(db.tab || "groups");
}
renderAll();
