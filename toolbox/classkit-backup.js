/* Class Kit backup: classes to a .json file and back (another device, the installed app on iPad, a safe copy).
   A file coming from outside is never trusted: every class is rebuilt field by field. */
export const FORMAT = "classkit-backup";

export function pack(classes) {
  return JSON.stringify({ format: FORMAT, version: 1, exported: new Date().toISOString(), classes }, null, 1);
}

const str = (v, max, dflt = "") => (typeof v === "string" ? v.slice(0, max) : dflt);
const int = (v, lo, hi, dflt) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : dflt);
const bool = (v, dflt) => (typeof v === "boolean" ? v : dflt);
const one = (v, list, dflt) => (list.includes(v) ? v : dflt);
const arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const okId = (v) => typeof v === "string" && /^[a-z0-9]{2,40}$/i.test(v) && !(v in {});
const okSeat = (v) => typeof v === "string" && /^\d{1,2}\.\d\.\d$/.test(v);

function cleanClass(raw, uid) {
  const c = obj(raw), ids = new Map(), used = new Set();
  const students = arr(c.students).slice(0, 200).map(obj).filter((s) => str(s.name, 80).trim()).map((s) => {
    const id = okId(s.id) && !used.has(s.id) ? s.id : uid("s");
    used.add(id); if (typeof s.id === "string" && !ids.has(s.id)) ids.set(s.id, id);
    return { id, name: str(s.name, 80).trim(), absent: bool(s.absent, false) };
  });
  const ref = (v) => ids.get(v);
  const refs = (v) => arr(v).map(ref).filter(Boolean);
  const g = obj(c.groups), w = obj(c.wheel), s = obj(c.seats), p = obj(s.print);
  const seats = {
    rows: int(s.rows, 1, 10, 5), cols: int(s.cols, 1, 6, 3), front: bool(s.front, true), teacher: bool(s.teacher, false),
    tap: one(s.tap, ["swap", "desks", "lock", "off"], "swap"), desk: one(s.desk, ["left", "none", "right"], "right"),
    map: Object.fromEntries(Object.entries(obj(s.map)).filter(([k, v]) => okSeat(k) && ref(v)).map(([k, v]) => [k, ref(v)])),
    locked: arr(s.locked).filter(okSeat), off: arr(s.off).filter(okSeat),
    print: {
      head: bool(p.head, true), headTxt: str(p.headTxt, 120), board: bool(p.board, true), empty: bool(p.empty, true),
      color: one(p.color, ["none", "one", "row"], "none"), swatch: int(p.swatch, 0, 6, 0), land: bool(p.land, false), size: one(p.size, ["S", "M", "L"], "M"),
    },
  };
  if (Array.isArray(s.sizes)) seats.sizes = s.sizes.slice(0, 10).map((r) => arr(r).slice(0, 6).map((n) => int(n, 1, 4, 2)));
  else {                                   // plans saved before desk groups: classkit.js converts them
    seats.pair = bool(s.pair, true);
    if (Array.isArray(s.layout)) seats.layout = s.layout.slice(0, 10).map((n) => int(n, 1, 6, 3));
  }
  const out = {
    id: okId(c.id) ? c.id : uid("c"),
    name: str(c.name, 80).trim() || "Class",
    students,
    apart: arr(c.apart).map((pr) => refs(pr)).filter((pr) => pr.length === 2 && pr[0] !== pr[1]),
    absentDay: str(c.absentDay, 10),
    groups: { mode: one(g.mode, ["size", "count"], "size"), n: int(g.n, 1, 40, 4), result: Array.isArray(g.result) ? g.result.slice(0, 200).map(refs) : null },
    wheel: { remove: bool(w.remove, true), sound: bool(w.sound, true), picked: refs(w.picked) },
    seats,
  };
  if (/^https:\/\/docs\.google\.com\//.test(str(c.sheet, 500))) out.sheet = c.sheet.slice(0, 500);
  return out;
}

/* text of a file -> list of clean classes; throws with a message for the user */
export function unpack(text, uid) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error("This file is not a Class Kit backup"); }
  if (!d || d.format !== FORMAT || !d.classes || typeof d.classes !== "object") throw new Error("This file is not a Class Kit backup");
  const list = Object.values(d.classes).slice(0, 100).map((c) => cleanClass(c, uid));
  if (!list.length) throw new Error("No classes in this file");
  return list;
}

/* the class already on this device that an imported one corresponds to: same id, or else same name */
export function twin(classes, c) {
  if (Object.prototype.hasOwnProperty.call(classes, c.id)) return c.id;
  return Object.keys(classes).find((id) => classes[id].name.trim().toLowerCase() === c.name.toLowerCase()) || null;
}

/* put the classes in: replace = overwrite the twins, otherwise keep both (the new one gets "(2)") */
export function merge(classes, list, replace, uid) {
  const added = [];
  for (const src of list) {
    const c = structuredClone(src), t = twin(classes, c);
    if (t && replace && !added.includes(t)) c.id = t;
    else if (t || added.includes(c.id)) {
      c.id = uid("c");
      const names = new Set(Object.values(classes).map((x) => x.name));
      if (names.has(c.name)) { let n = 2; while (names.has(`${src.name} (${n})`)) n++; c.name = `${src.name} (${n})`; }
    }
    classes[c.id] = c; added.push(c.id);
  }
  return added;
}
