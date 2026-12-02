/* Alba · flashcards — the engine (pure functions, no DOM: tested in tests/alba-engine.test.mjs).
   Named after a physics colleague who loved flashcards as a way of teaching.

   Every way of loading a deck ends here and becomes { title, cards: [{ front, back }], issues, format }:
     · Markdown (the format to ask an AI for):  "# Deck title", then "## front" and the back below it
     · a table: pasted from Excel/Sheets (tabs), CSV (, or ;), or a Markdown table (| front | back |)
     · rows already read from a .xlsx / .ods file (classkit-import.js)
   Then each face is split into text and LaTeX (segments) and the text gets a little formatting
   (**bold**, *italic*, "- " lists, line breaks). The page turns the LaTeX into markup with MathLive. */

const clean = (s) => String(s ?? "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");

/* ---------- Markdown: "## front" + back ---------- */
const FRONT_PREFIX = /^(?:\d{1,3}[.)]\s+|(?:q|d|domanda|question|fronte|front)\s*[:.]\s*)/i;
const BACK_PREFIX = /^(?:risposta|answer|retro|back|r)\s*:\s*/i;

function trimLines(lines) {
  let a = 0, b = lines.length;
  while (a < b && (!lines[a].trim() || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[a]))) a++;
  while (b > a && (!lines[b - 1].trim() || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[b - 1]))) b--;
  return lines.slice(a, b);
}

/* An AI often wraps its answer in ```markdown … ``` and adds a sentence before or after:
   keep only what is inside the first fence that contains a "## " line. */
export function unfence(text) {
  const m = /^[ \t]*```[\w-]*[ \t]*\n([\s\S]*?)\n[ \t]*```[ \t]*$/m.exec(text);
  return m && /^ {0,3}##\s/m.test(m[1]) ? m[1] : text;
}

export function parseMarkdown(text) {
  const lines = unfence(clean(text)).split("\n");
  let title = "", cur = null;
  const cards = [], issues = [];
  const close = () => {
    if (!cur) return;
    const back = trimLines(cur.back).join("\n").replace(BACK_PREFIX, "").trim();
    if (!cur.front) issues.push({ line: cur.line, msg: "empty front" });
    else if (!back) issues.push({ line: cur.line, msg: "no back" });
    if (cur.front || back) cards.push({ front: cur.front, back, line: cur.line });
    cur = null;
  };
  lines.forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    let m;
    if ((m = /^ {0,3}#\s+(.+?)\s*#*$/.exec(line)) && !title && !cur) { title = m[1].trim(); return; }
    if ((m = /^ {0,3}##\s+(.+?)\s*#*$/.exec(line))) {
      close();
      cur = { front: m[1].replace(FRONT_PREFIX, "").trim(), back: [], line: i + 1 };
      return;
    }
    if (cur) cur.back.push(line.replace(/^ {0,3}#{3,6}\s+(.*)$/, "**$1**"));   // ### inside a back: a bold line
  });
  close();
  return { title, cards, issues, format: "markdown" };
}

/* ---------- tables ---------- */
/* CSV / TSV with quotes (RFC 4180): fields may contain the separator, "" and line breaks. */
export function parseDelimited(text, delim) {
  text = clean(text);
  if (/^sep=.\n/i.test(text)) { delim = delim || text[4]; text = text.slice(6); }   // Excel's "sep=;" line
  if (!delim) delim = guessDelimiter(text);
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"' && cur.trim() === "") { q = true; cur = ""; }
    else if (ch === delim) { row.push(cur); cur = ""; }
    else if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += ch;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim()));
}

/* The separator: the one that appears (outside quotes) on most of the first lines; tab wins ties. */
export function guessDelimiter(text) {
  const lines = clean(text).split("\n").filter((l) => l.trim()).slice(0, 20);
  const score = (d) => lines.filter((l) => l.replace(/"[^"]*"/g, "").includes(d)).length;
  const t = score("\t"), s = score(";"), c = score(",");
  if (t && t >= s && t >= c) return "\t";
  if (s && s >= c) return ";";
  return c ? "," : "\t";
}

/* Markdown table: | Front | Back |, with the |---|---| line. Returns null if the text is not one. */
export function parseMarkdownTable(text) {
  const lines = clean(text).split("\n").map((l) => l.trim()).filter(Boolean);
  const tab = lines.filter((l) => l.startsWith("|"));
  if (tab.length < 2 || tab.length < lines.length * 0.6) return null;
  const sep = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
  const cells = (l) => {
    const out = []; let cur = "", math = false;
    const s = l.replace(/^\|/, "").replace(/\|$/, "");
    for (let i = 0; i < s.length; i++) {             // a | inside $…$ (absolute value) or written \| stays in the cell
      const ch = s[i];
      if (ch === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
      if (ch === "$") math = !math;
      if (ch === "|" && !math) { out.push(cur.trim()); cur = ""; } else cur += ch;
    }
    out.push(cur.trim());
    return out.map((c) => c.replace(/<br\s*\/?>/gi, "\n"));
  };
  return tab.filter((l) => !sep.test(l)).map(cells);
}

const HEAD_FRONT = /^(fronte|front|domanda|domande|question|questions|q|termine|term|concetto|concept|parola|word)$/i;
const HEAD_BACK = /^(retro|back|risposta|risposte|answer|answers|a|r|definizione|definition|spiegazione|explanation|significato|meaning)$/i;
const isNumber = (s) => /^\d{1,4}[.)]?$/.test(String(s).trim());

/* rows of cells → cards. Front and back are the first two columns with text
   (a leading column of row numbers 1, 2, 3… is skipped). A header row is recognised and dropped. */
export function cardsFromRows(rows, { title = "" } = {}) {
  rows = rows.map((r) => (r || []).map((c) => clean(c).trim()));
  const width = Math.max(0, ...rows.map((r) => r.length));
  let cols = [];
  for (let c = 0; c < width; c++) {
    const vals = rows.map((r) => r[c] || "").filter(Boolean);
    if (!vals.length) continue;
    if (!cols.length && vals.length >= 2 && vals.every(isNumber)) continue;   // the 1, 2, 3… column
    cols.push(c);
    if (cols.length === 2) break;
  }
  const issues = [], cards = [];
  if (!cols.length) return { title, cards, issues, format: "table" };
  const [cf, cb] = cols;
  let start = 0;
  if (rows.length && (HEAD_FRONT.test(rows[0][cf] || "") || HEAD_BACK.test(rows[0][cb] || ""))) start = 1;
  for (let i = start; i < rows.length; i++) {
    const front = rows[i][cf] || "", back = cb === undefined ? "" : rows[i][cb] || "";
    if (!front && !back) continue;
    if (!front) issues.push({ line: i + 1, msg: "empty front" });
    else if (!back) issues.push({ line: i + 1, msg: "no back" });
    cards.push({ front, back, line: i + 1 });
  }
  return { title, cards, issues, format: "table" };
}

/* ---------- any pasted text ---------- */
export function parseAny(text, { kind = "" } = {}) {
  text = clean(text);
  if (!text.trim()) return { title: "", cards: [], issues: [], format: "empty" };
  if (kind !== "csv" && /^ {0,3}##\s+\S/m.test(text)) return parseMarkdown(text);
  const md = kind === "csv" ? null : parseMarkdownTable(text);
  if (md) {
    const title = (/^ {0,3}#\s+(.+)$/m.exec(text) || [])[1] || "";
    return { ...cardsFromRows(md, { title: title.trim() }), format: "md-table" };
  }
  const delim = kind === "csv" ? null : guessDelimiter(text);
  const rows = parseDelimited(text, delim);
  const r = cardsFromRows(rows);
  if (r.cards.length && r.cards.every((c) => !c.back)) {         // one column only: not a deck
    return { title: "", cards: [], issues: [{ line: 1, msg: "only one column: add the backs" }], format: "table" };
  }
  return { ...r, format: delim === "\t" ? "tsv" : "csv" };
}

/* ---------- a face: text and LaTeX ---------- */
/* $…$ and \(…\) inline, $$…$$ and \[…\] displayed. As in Pandoc: the opening $ is not followed by a
   space and the closing $ is not preceded by a space nor followed by a digit, so "5 $ and 6 $" stays text.
   \$ is a dollar sign. */
export function segments(s) {
  s = clean(s);
  const out = [];
  let text = "";
  const push = (t, v, display) => {
    if (text) { out.push({ t: "text", v: text }); text = ""; }
    out.push({ t, v, display });
  };
  for (let i = 0; i < s.length; ) {
    if (s[i] === "\\" && s[i + 1] === "$") { text += "$"; i += 2; continue; }
    if (s.startsWith("$$", i)) {
      const j = s.indexOf("$$", i + 2);
      if (j > i + 2) { push("math", s.slice(i + 2, j).trim(), true); i = j + 2; continue; }
    }
    if (s.startsWith("\\[", i)) {
      const j = s.indexOf("\\]", i + 2);
      if (j > i + 2) { push("math", s.slice(i + 2, j).trim(), true); i = j + 2; continue; }
    }
    if (s.startsWith("\\(", i)) {
      const j = s.indexOf("\\)", i + 2);
      if (j > i + 2) { push("math", s.slice(i + 2, j).trim(), false); i = j + 2; continue; }
    }
    if (s[i] === "$" && s[i + 1] && !/\s/.test(s[i + 1])) {
      let j = i + 1, found = -1;
      while ((j = s.indexOf("$", j)) !== -1) {
        if (s[j - 1] === "\\") { j++; continue; }
        if (!/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || "")) { found = j; break; }
        j++;
      }
      if (found > i + 1) { push("math", s.slice(i + 1, found), false); i = found + 1; continue; }
    }
    text += s[i++];
  }
  if (text) out.push({ t: "text", v: text });
  return out;
}

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Light formatting of a text segment (already safe: everything is escaped first). */
export function formatText(v) {
  let h = escapeHtml(v);
  h = h.replace(/\*\*(\S(?:[\s\S]*?\S)?)\*\*/g, "<b>$1</b>");
  h = h.replace(/(^|[^*\w])\*(\S(?:[^*\n]*?\S)?)\*(?!\w)/g, "$1<i>$2</i>");
  h = h.replace(/(^|\n)\s*[-•*]\s+/g, "$1• ");                       // "- item" → "• item"
  return h.replace(/\n/g, "<br>");
}

/* The whole face as HTML; math(latex, display) is given by the page (MathLive). */
export function faceHtml(s, math) {
  return segments(s).map((g) => {
    if (g.t === "text") return formatText(g.v);
    let m;
    try { m = math(g.v, g.display); } catch (e) { m = null; }
    if (m == null) m = `<code>${escapeHtml(g.v)}</code>`;
    return g.display ? `<span class="dm">${m}</span>` : `<span class="im">${m}</span>`;
  }).join("").replace(/^(<br>)+|(<br>)+$/g, "");
}

/* ---------- back out: Markdown and CSV (for Excel) ---------- */
export function toMarkdown(deck) {
  const head = deck.title ? `# ${deck.title}\n\n` : "";
  return head + deck.cards.map((c) => `## ${c.front.replace(/\n/g, " ")}\n${c.back}\n`).join("\n");
}
export function toCSV(deck, sep = ";") {
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
  return "﻿" + [["Fronte", "Retro"], ...deck.cards.map((c) => [c.front, c.back])].map((r) => r.map(q).join(sep)).join("\r\n") + "\r\n";
}

/* Fisher–Yates: a uniformly random order of 0…n−1 (rand is injectable for the tests). */
export function shuffled(n, rand = Math.random) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
