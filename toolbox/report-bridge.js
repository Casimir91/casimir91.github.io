/* Toolbox — bridge to the Lab Report tool.
   Any tool of this site can send a picture to the report with one line:

     import { sendToReport } from "/toolbox/report-bridge.js";
     button.onclick = () => sendToReport(canvas, { title: "Position against time" });

   The picture is kept in this browser only (IndexedDB "toolbox-report"); nothing is uploaded.
   Call sendToReport from a click handler: it opens (or reaches) the report tab at once,
   before any await, so that the pop-up blocker lets it through. */

const DB = "toolbox-report", VER = 1;
let dbp;

export function openDB() {
  return (dbp ||= new Promise((res, rej) => {
    const rq = indexedDB.open(DB, VER);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains("images")) db.createObjectStore("images", { keyPath: "id" });
      if (!db.objectStoreNames.contains("inbox")) db.createObjectStore("inbox", { autoIncrement: true });
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  }));
}

async function run(store, mode, fn) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out && "result" in out ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
export const putImageAs = (id, blob, name = "") => run("images", "readwrite", (s) => s.put({ id, blob, name, created: Date.now() }));
export async function putImage(blob, name = "") { const id = newId(); await putImageAs(id, blob, name); return id; }
export const getImage = (id) => run("images", "readonly", (s) => s.get(id));
export const listImages = () => run("images", "readonly", (s) => s.getAll());
export const deleteImage = (id) => run("images", "readwrite", (s) => s.delete(id));
export const pushInbox = (item) => run("inbox", "readwrite", (s) => s.add(item));

/** Empties the inbox and returns what was in it (one transaction: two tabs never get the same item). */
export async function takeInbox() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const t = db.transaction("inbox", "readwrite"), s = t.objectStore("inbox"), out = [];
    s.openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (c) { out.push(c.value); c.delete(); c.continue(); }
    };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  });
}

/** source: a <canvas> or an image Blob. Canvas pictures are flattened onto a white background
    (the report page is white paper, so light lines on a transparent canvas would vanish). */
export async function sendToReport(source, { title = "", background = "#ffffff" } = {}) {
  const w = window.open("", "toolbox-report");           // synchronous, before any await
  let fresh = false;
  try { fresh = !!w && w.location.href === "about:blank"; } catch (e) {}
  try {
    let blob = source;
    if (typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement) {
      const c = document.createElement("canvas");
      c.width = source.width; c.height = source.height;
      const x = c.getContext("2d");
      x.fillStyle = background; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(source, 0, 0);
      blob = await new Promise((r) => c.toBlob(r, "image/png"));
    }
    if (!(blob instanceof Blob)) throw new Error("sendToReport expects a canvas or an image Blob");
    const id = await putImage(blob, title);
    await pushInbox({ id, title, at: Date.now() });
    const ch = new BroadcastChannel("toolbox-report");   // a report tab that is already open picks it up
    ch.postMessage("inbox");
    setTimeout(() => ch.close(), 200);
    if (w) { if (fresh) w.location.href = new URL("./report.html", import.meta.url).href; else w.focus(); }
    return { id, openedNew: fresh };
  } catch (err) {
    if (fresh && w) w.close();
    throw err;
  }
}
