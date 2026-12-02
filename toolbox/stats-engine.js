/* Grade statistics: pure functions (no DOM), tested in tests/stats-engine.test.mjs.
   Grades are numbers from 0 to 10; halves and quarters are normal (6.5, 6.25, 6.75). */

/* ---------- reading numbers and tables ---------- */
const FR = { "½": ".5", "¼": ".25", "¾": ".75" };
export function num(s) {
  s = String(s ?? "").trim().replace(/[½¼¾]/g, (m) => FR[m]).replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? +s : null;
}
export const MAXG = 10;

/* pasted text -> rows of cells. Tabs (spreadsheet), ";" , or "Name,T1,T2" CSV; otherwise one cell per line.
   A comma is a decimal mark unless the first line starts with a word and most lines hold a comma. */
export function toRows(text) {
  const lines = String(text).replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const has = (ch) => lines.filter((l) => l.includes(ch)).length;
  let d = null;
  if (has("\t")) d = "\t";
  else if (has(";")) d = ";";
  else if (/^[^\d\s.,+-][^,]*,/.test(lines[0]) && has(",") >= Math.ceil(lines.length / 2)) d = ",";
  if (d) return lines.map((l) => l.split(d).map((s) => s.trim()));
  const rows = [];
  for (const l of lines) {
    const toks = l.split(/\s+/);
    if (toks.length > 1 && toks.every((t) => num(t) !== null)) { toks.forEach((t) => rows.push([t])); continue; }   // "6 7 8.5"
    const m = /^(.*?\p{L}.*?)\s+([\d.,½¼¾]+)$/u.exec(l);                                                       // "Anna 6,5"
    rows.push(m ? [m[1], m[2]] : [l]);
  }
  return rows;
}

const INDEXHEAD = /^(n\.?|nr\.?|#|num|numero|no\.?)$/i;
/* rows of cells -> { names[], tests: [{ name, vals[] }], ignored, rows } ; vals[i] is a number or null */
export function table(rows) {
  rows = rows.map((r) => r.map((c) => String(c ?? "").replace(/\s+/g, " ").trim()));
  let header = null;
  if (rows.length > 1 && rows[0].some(Boolean) && rows[0].every((c) => c === "" || num(c) === null)) header = rows.shift();
  const width = Math.max(0, ...rows.map((r) => r.length));
  const col = (c) => rows.map((r) => r[c] ?? "");
  const kinds = [];
  for (let c = 0; c < width; c++) {
    const v = col(c).filter(Boolean);
    const numeric = v.filter((x) => num(x) !== null).length;
    kinds.push({ c, n: v.length, numeric, text: v.length - numeric, head: header ? header[c] || "" : "" });
  }
  let nameCol = -1;
  if (width >= 2) { const k = kinds.find((k) => k.text > k.numeric); if (k) nameCol = k.c; }
  let tests = kinds.filter((k) => k.c !== nameCol && k.numeric > 0 && k.numeric >= k.text && !INDEXHEAD.test(k.head));
  const isIndex = (k) => { const v = col(k.c).map(num); return v.length >= 11 && v.every((x, i) => x === i + 1); };
  if (tests.length > 1) tests = tests.filter((k) => !isIndex(k));
  let ignored = 0;
  const out = tests.map((k, i) => ({
    name: k.head || (tests.length > 1 ? `Test ${i + 1}` : "Grades"),
    vals: col(k.c).map((x) => {
      if (!x) return null;
      const v = num(x);
      if (v === null || v > MAXG) { ignored++; return null; }
      return v;
    }),
  }));
  const names = nameCol >= 0 ? col(nameCol).map((x) => x.replace(/^\d+[.)]\s*/, "")) : rows.map(() => "");
  return { names, tests: out, ignored, rows: rows.length };
}

/* one series [{ v, name }] from a test, or the per-student average of all tests (index -1) */
export function series(tb, index) {
  const out = [];
  if (index < 0) {
    for (let r = 0; r < tb.rows; r++) {
      const xs = tb.tests.map((t) => t.vals[r]).filter((x) => x !== null && x !== undefined);
      if (xs.length) out.push({ v: xs.reduce((a, b) => a + b, 0) / xs.length, name: tb.names[r] });
    }
  } else {
    tb.tests[index].vals.forEach((v, r) => { if (v !== null) out.push({ v, name: tb.names[r] }); });
  }
  return out;
}

/* ---------- statistics ---------- */
const r6 = (x) => Math.round(x * 1e6) / 1e6;
export function quantile(sorted, p) {                 // inclusive method, as Excel QUARTILE.INC and NumPy's default
  const h = (sorted.length - 1) * p, i = Math.floor(h);
  return sorted[i] + (h - i) * ((sorted[i + 1] ?? sorted[i]) - sorted[i]);
}
export function stats(values, pass = 6) {
  const v = values.slice().sort((a, b) => a - b), n = v.length;
  if (!n) return null;
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const median = quantile(v, 0.5), q1 = quantile(v, 0.25), q3 = quantile(v, 0.75), iqr = q3 - q1;
  const m2 = v.reduce((a, x) => a + (x - mean) ** 2, 0) / n;
  const m3 = v.reduce((a, x) => a + (x - mean) ** 3, 0) / n;
  const m4 = v.reduce((a, x) => a + (x - mean) ** 4, 0) / n;
  const sd = Math.sqrt(m2), s = n > 1 ? Math.sqrt((m2 * n) / (n - 1)) : NaN;
  const skew = sd > 1e-9 ? m3 / sd ** 3 : 0, kurt = sd > 1e-9 ? m4 / sd ** 4 - 3 : 0;
  const freq = new Map();
  v.forEach((x) => freq.set(r6(x), (freq.get(r6(x)) || 0) + 1));
  const top = Math.max(...freq.values());
  const modes = top > 1 ? [...freq].filter(([, f]) => f === top).map(([x]) => x) : [];
  const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
  const outliers = v.filter((x) => x < lo || x > hi);
  const inside = v.filter((x) => x >= lo && x <= hi);
  const passing = v.filter((x) => x >= pass).length;
  return {
    n, v, mean, median, modes, modeFreq: top, min: v[0], max: v[n - 1], range: v[n - 1] - v[0],
    q1, q3, iqr, sd, s, skew, kurt, outliers, whiskLo: inside[0], whiskHi: inside[inside.length - 1],
    passing, passPct: (100 * passing) / n,
  };
}

/* histogram on [lo, 10]: bars [a, a+w) and the last one closed (as NumPy) */
export function histogram(values, w = 1, lo = 1) {
  lo = Math.min(lo, Math.floor(Math.min(...values, lo)));
  const k = Math.round((MAXG - lo) / w), bins = [];
  for (let i = 0; i < k; i++) bins.push({ a: lo + i * w, b: lo + (i + 1) * w, count: 0, items: [] });
  return { lo, w, bins, add(item) { const i = Math.min(k - 1, Math.max(0, Math.floor((item.v - lo) / w + 1e-9))); bins[i].count++; bins[i].items.push(item); } };
}
export function hist(items, w = 1, lo = 1) {
  const h = histogram(items.map((x) => x.v), w, lo);
  items.forEach((it) => h.add(it));
  return h;
}

/* histogram with bars CENTRED on the grades: the bar of c covers c ± w/2, centres run from lo to 10 in steps of w.
   A grade exactly between two centres goes to the one that is a whole grade (6.25 → 6, 6.75 → 7: "7−" and "7+" belong to 7);
   with whole-grade bars (w = 1) a half goes up (6.5 → 7). */
export function histC(items, w = 0.5, lo = 1) {
  const vals = items.map((x) => x.v);
  lo = Math.min(lo, Math.floor(Math.min(...vals, lo)));
  const k = Math.round((MAXG - lo) / w) + 1, bins = [];
  for (let i = 0; i < k; i++) { const c = lo + i * w; bins.push({ c, a: c - w / 2, b: c + w / 2, count: 0, items: [] }); }
  const whole = (x) => Math.abs(x - Math.round(x)) < 1e-9;
  const index = (v) => {
    const t = (v - lo) / w, f = Math.floor(t + 1e-9), frac = t - f;
    let i;
    if (Math.abs(frac - 0.5) < 1e-9) i = whole(lo + f * w) && !whole(lo + (f + 1) * w) ? f : f + 1;
    else i = Math.round(t);
    return Math.min(k - 1, Math.max(0, i));
  };
  return { lo, w, bins, add(item) { const b = bins[index(item.v)]; b.count++; b.items.push(item); } };
}
export function histCenter(items, w = 0.5, lo = 1) {
  const h = histC(items, w, lo);
  items.forEach((it) => h.add(it));
  return h;
}

/* ---------- guided reading: very short lines ---------- */
/* Peaks of the grades on half-grade bars, smoothed over about one grade.
   Two peaks count only if the valley between them is clearly lower. */
export function peaks(values) {
  const h = hist(values.map((v) => ({ v })), 0.5, 0), c = h.bins.map((b) => b.count), K = [1, 2, 3, 2, 1];
  const sm = c.map((_, i) => K.reduce((a, k, j) => a + k * (c[i + j - 2] || 0), 0) / 9);
  const mx = Math.max(...sm);
  let ps = [];
  for (let i = 0; i < sm.length; i++) if (sm[i] >= 0.35 * mx && sm[i] > (sm[i - 1] ?? -1) && sm[i] >= (sm[i + 1] ?? -1)) ps.push(i);
  let merged = true;
  while (merged && ps.length > 1) {
    merged = false;
    for (let j = 0; j < ps.length - 1; j++) {
      const a = ps[j], b = ps[j + 1], valley = Math.min(...sm.slice(a, b + 1));
      if (b - a < 3 || valley > 0.6 * Math.min(sm[a], sm[b])) { ps.splice(sm[a] >= sm[b] ? j + 1 : j, 1); merged = true; break; }
    }
  }
  return ps.map((i) => ({ at: (h.bins[i].a + h.bins[i].b) / 2, height: sm[i] })).sort((x, y) => y.height - x.height);
}

const f2 = (x) => String(+x.toFixed(2)).replace('-', '−'), f0 = (x) => String(Math.round(x));
export function shape(st, values) {
  if (st.n < 5) return { key: "few", text: "Too few grades", term: "" };
  if (st.sd < 0.05) return { key: "same", text: `All ${f2(st.min)}`, term: "" };
  const ps = st.n >= 12 ? peaks(values) : peaks(values).slice(0, 1);
  if (ps.length >= 3) return { key: "many", text: "No single peak", term: "multimodal?" };
  if (ps.length === 2) {
    const [a, b] = ps.map((p) => p.at).sort((x, y) => x - y);
    return { key: "bi", text: `Two groups: ~${f0(a)} and ~${f0(b)}`, term: "bimodal?" };
  }
  if (st.kurt < -1 && Math.abs(st.skew) < 0.5 && st.range >= 4) return { key: "flat", text: "Flat: no clear peak", term: "uniform-like" };
  if (st.skew <= -0.5 && st.mean < st.median) return { key: "left", text: "Skewed left: mostly high", term: `negative skew g₁ ${f2(st.skew)}` };
  if (st.skew >= 0.5 && st.mean > st.median) return { key: "right", text: "Skewed right: mostly low", term: `positive skew g₁ +${f2(st.skew)}` };
  return { key: "sym", text: `One peak near ${f0(ps[0] ? ps[0].at : st.median)}`, term: "roughly symmetric" };
}
export function reading(st, values, pass = 6) {
  const sh = shape(st, values), lines = [sh];
  if (st.n < 5 || sh.key === "same") return lines;
  if (st.sd < 0.8) lines.push({ key: "spread", text: "Very close together", term: `σ ${f2(st.sd)}` });
  else if (st.sd >= 2) lines.push({ key: "spread", text: "Very spread out", term: `σ ${f2(st.sd)}` });
  const fail = st.n - st.passing;
  lines.push({ key: "pass", text: fail === 0 ? `Everyone ${f2(pass)}+` : st.passing === 0 ? `No one at ${f2(pass)}` : `${fail} below ${f2(pass)}`, term: "" });
  if (st.outliers.length) lines.push({ key: "out", text: `Outlier${st.outliers.length > 1 ? "s" : ""}: ${st.outliers.slice(0, 3).map(f2).join(", ")}${st.outliers.length > 3 ? "…" : ""}`, term: "1.5·IQR rule" });
  return lines;
}
