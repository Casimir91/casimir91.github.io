/* Class Kit: turn a file, a pasted text or a Google Sheet into a table of cells.
   Everything is read in the browser: nothing is uploaded anywhere (except the request to Google
   when a Sheet link is used, and only for that sheet).
   Supported: .xlsx .ods .docx (zip + XML, unpacked with DecompressionStream), .csv .tsv .txt.
   Old binary .xls / .doc are not supported: save them as .xlsx / .docx or copy-paste. */

/* ---------- zip ---------- */
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot open zipped files: copy and paste the names instead.");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("The file is not a valid .xlsx / .docx / .ods");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    const off = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    files[name] = { method, size, off };
    p += 46 + nl + xl + cl;
  }
  return {
    has: (n) => n in files,
    names: () => Object.keys(files),
    async text(n) {
      const f = files[n]; if (!f) return null;
      const start = f.off + 30 + v.getUint16(f.off + 26, true) + v.getUint16(f.off + 28, true);
      const raw = u8.subarray(start, start + f.size);
      const out = f.method === 0 ? raw : await inflateRaw(raw);
      return dec.decode(out);
    },
  };
}
const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const byTag = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
const txt = (node, tag) => byTag(node, tag).map((t) => t.textContent).join("");

/* ---------- formats -> rows of strings ---------- */
const colIndex = (ref) => { const m = /^[A-Z]+/.exec(ref || "A"); let n = 0; for (const c of m[0]) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };

async function readXlsx(buf) {
  const z = await unzip(buf);
  let sheetPath = "xl/worksheets/sheet1.xml";
  try {                                                   // the first sheet of the workbook, as Excel orders them
    const wb = xml(await z.text("xl/workbook.xml"));
    const first = byTag(wb, "sheet")[0];
    const rid = first && (first.getAttribute("r:id") || first.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"));
    const rels = xml(await z.text("xl/_rels/workbook.xml.rels"));
    const rel = byTag(rels, "Relationship").find((r) => r.getAttribute("Id") === rid);
    if (rel) { const t = rel.getAttribute("Target").replace(/^\//, ""); sheetPath = t.startsWith("xl/") ? t : "xl/" + t; }
  } catch (e) {}
  const shared = z.has("xl/sharedStrings.xml") ? byTag(xml(await z.text("xl/sharedStrings.xml")), "si").map((si) => txt(si, "t")) : [];
  const sheet = xml(await z.text(sheetPath) || "<x/>");
  const rows = [];
  for (const r of byTag(sheet, "row")) {
    const row = [];
    for (const c of byTag(r, "c")) {
      const t = c.getAttribute("t"), vEl = byTag(c, "v")[0];
      let val = "";
      if (t === "s") val = shared[+(vEl ? vEl.textContent : -1)] ?? "";
      else if (t === "inlineStr") val = txt(c, "t");
      else val = vEl ? vEl.textContent : "";
      row[colIndex(c.getAttribute("r"))] = val;
    }
    rows.push([...row].map((x) => x ?? ""));
  }
  return rows;
}
async function readOds(buf) {
  const z = await unzip(buf);
  const doc = xml(await z.text("content.xml"));
  const table = byTag(doc, "table")[0]; if (!table) return [];
  const rows = [];
  for (const r of byTag(table, "table-row")) {
    const row = [];
    for (const c of [...r.children].filter((n) => n.localName === "table-cell" || n.localName === "covered-table-cell")) {
      const rep = Math.min(+(c.getAttribute("table:number-columns-repeated") || 1), 50);
      const val = byTag(c, "p").map((p) => p.textContent).join(" ");
      for (let i = 0; i < rep; i++) row.push(val);
    }
    const reps = Math.min(+(r.getAttribute("table:number-rows-repeated") || 1), 5);
    if (row.some((x) => x.trim())) for (let i = 0; i < reps; i++) rows.push(row);
    if (rows.length > 2000) break;
  }
  return rows;
}
async function readDocx(buf) {
  const z = await unzip(buf);
  const doc = xml(await z.text("word/document.xml"));
  const tables = byTag(doc, "tbl");
  if (tables.length) {                                    // a table in the document: rows and cells
    return byTag(tables[0], "tr").map((tr) => byTag(tr, "tc").map((tc) => byTag(tc, "p").map((p) => txt(p, "t")).join(" ")));
  }
  return byTag(doc, "p").map((p) => [txt(p, "t")]);       // otherwise one paragraph = one name
}
function splitCSVLine(line, d) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
/* text: pasted from a spreadsheet (tabs), a CSV (; or ,), or a plain list (one name per line) */
export function readText(text, kind = "text") {
  text = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  if (!lines.length) return [];
  const count = (ch) => lines.slice(0, 20).filter((l) => l.includes(ch)).length;
  let d = null;
  if (count("\t") >= Math.ceil(lines.length / 2)) d = "\t";
  else if (kind === "csv" && count(";") >= count(",") && count(";")) d = ";";
  else if (kind === "csv" && count(",")) d = ",";
  else if (count(";") >= Math.ceil(lines.length * 0.8) && lines.length > 1) d = ";";
  if (!d && lines.length === 1 && /[,;]/.test(lines[0])) return lines[0].split(/[,;]/).map((s) => [s.trim()]).filter((r) => r[0]);
  if (!d) return lines.map((l) => [l.trim()]);
  return lines.map((l) => splitCSVLine(l, d).map((s) => s.trim()));
}

export async function readFile(file) {
  const name = file.name.toLowerCase();
  const ext = name.split(".").pop();
  if (ext === "xls" || ext === "doc") throw new Error(`Old .${ext} files can't be read here: save as .${ext}x or copy and paste the names.`);
  if (["xlsx", "xlsm"].includes(ext)) return readXlsx(await file.arrayBuffer());
  if (ext === "ods") return readOds(await file.arrayBuffer());
  if (ext === "docx") return readDocx(await file.arrayBuffer());
  if (["csv", "tsv", "txt", "text", "md"].includes(ext) || file.type.startsWith("text/")) return readText(await file.text(), ext === "csv" ? "csv" : "text");
  throw new Error("Unsupported file: use .xlsx, .ods, .docx, .csv or .txt");
}

/* Google Sheets: the sheet must be shared "Anyone with the link" (or published to the web). */
export function sheetCsvUrl(link) {
  const s = String(link).trim();
  const gid = (/[#&?]gid=(\d+)/.exec(s) || [])[1];
  let m = /\/spreadsheets\/d\/e\/([\w-]+)/.exec(s);
  if (m) return `https://docs.google.com/spreadsheets/d/e/${m[1]}/pub?output=csv${gid ? "&gid=" + gid : ""}`;
  m = /\/spreadsheets\/d\/([\w-]{20,})/.exec(s);
  if (m) return `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${gid ? "&gid=" + gid : ""}`;
  return null;
}
export async function readSheet(link) {
  const url = sheetCsvUrl(link);
  if (!url) throw new Error("This doesn't look like a Google Sheets link.");
  let res;
  try { res = await fetch(url, { credentials: "omit" }); }
  catch (e) { throw new Error("Google didn't answer. Share the sheet as \"Anyone with the link\" (viewer), or copy the column and paste it."); }
  const t = await res.text();
  if (!res.ok || /^\s*</.test(t)) throw new Error("The sheet is private. In Google Sheets: Share → General access → Anyone with the link. Or copy the column and paste it.");
  return readText(t, "csv");
}

/* ---------- table -> names ---------- */
const HEADER = /^(n\.?|nr\.?|#|num(ero)?|nome|nomi|name|names|first ?name|cognome|surname|last ?name|studente|studenti|alunno|alunni|student|students|pupil|classe|class)$/i;
export function analyse(rows) {
  rows = rows.map((r) => r.map((c) => String(c ?? "").replace(/\s+/g, " ").trim()));
  const width = Math.max(0, ...rows.map((r) => r.length));
  const cols = [];
  for (let c = 0; c < width; c++) {
    const vals = rows.map((r) => r[c] || "");
    const filled = vals.filter(Boolean);
    const texty = filled.filter((x) => /\p{L}/u.test(x) && !/^\d+([.,]\d+)?$/.test(x)).length;
    cols.push({ index: c, header: HEADER.test(vals[0] || "") ? vals[0] : null, filled: filled.length, texty, sample: filled.slice(0, 4) });
  }
  const header = cols.some((c) => c.header);
  // best guess: a column called "nome/name", else the most "text-like" one
  const named = cols.find((c) => c.header && /^(nome|nomi|name|names|first ?name)$/i.test(c.header));
  const best = named || [...cols].sort((a, b) => b.texty - a.texty)[0];
  return { rows, cols: cols.filter((c) => c.filled), header, best: best ? best.index : 0 };
}
export function namesFrom(rows, col, { header = false, keep = "all" } = {}) {
  const out = [];
  rows.forEach((r, i) => {
    if (header && i === 0) return;
    let v = String(r[col] ?? "").replace(/\s+/g, " ").trim();
    if (!v || !/\p{L}/u.test(v)) return;
    v = v.replace(/^\d+[.)]\s*/, "");                     // "1. Anna" -> "Anna"
    if (keep === "first") v = v.split(" ")[0];
    else if (keep === "last") v = v.split(" ").slice(-1)[0];
    out.push(v);
  });
  return out;
}
