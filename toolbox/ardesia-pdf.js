/* Ardesia: minimal multi-page PDF writer (no dependencies).
   Each page is one raster image: raw RGB compressed with Flate (lossless, sharp lines)
   or, where CompressionStream is missing, a JPEG.
   pages: [{ w, h, data: Uint8Array, filter: "FlateDecode" | "DCTDecode" }]  (w,h in pixels)
   → Blob (application/pdf). The PDF page is 960 pt wide with the proportions of the image, or p.wPt × p.hPt when given
   (sheet formats). p.alpha = optional Flate-compressed 8-bit alpha. */
export function buildPdf(pages, { widthPt = 960, title = "Ardesia" } = {}) {
  const enc = new TextEncoder();
  const chunks = [];
  let len = 0;
  const push = (d) => { const b = typeof d === "string" ? enc.encode(d) : d; chunks.push(b); len += b.length; };
  const offsets = [];
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
  const streamObj = (n, dict, bytes) => {
    offsets[n] = len;
    push(`${n} 0 obj\n<< ${dict} /Length ${bytes.length} >>\nstream\n`);
    push(bytes);
    push("\nendstream\nendobj\n");
  };

  /* four objects per page: page, content, image, soft mask (alpha; "null" when the page is opaque) */
  push("%PDF-1.4\n");
  const kids = pages.map((_, i) => `${3 + 4 * i} 0 R`).join(" ");
  const infoN = 3 + 4 * pages.length;
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  pages.forEach((p, i) => {
    const pg = 3 + 4 * i, ct = pg + 1, im = pg + 2, sm = pg + 3;
    const W = +(p.wPt || widthPt).toFixed(2), H = +(p.hPt || (W * p.h) / p.w).toFixed(2);
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    streamObj(ct, "", enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`));
    streamObj(im, `/Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${p.filter}${p.alpha ? ` /SMask ${sm} 0 R` : ""}`, p.data);
    if (p.alpha) streamObj(sm, `/Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, p.alpha);
    else obj(sm, "null");
  });
  const safe = String(title).replace(/[^\w .-]/g, "");
  obj(infoN, `<< /Title (${safe}) /Producer (Ardesia, ermesfrosi.it) >>`);
  const n = infoN + 1;
  const xref = len;
  let x = `xref\n0 ${n}\n0000000000 65535 f \n`;
  for (let i = 1; i < n; i++) x += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  push(x);
  push(`trailer\n<< /Size ${n} /Root 1 0 R /Info ${infoN} 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: "application/pdf" });
}

/* canvas → page entry for buildPdf. { alpha: true } keeps the transparency (soft mask) */
export async function canvasToPdfPage(canvas, { alpha = false } = {}) {
  const w = canvas.width, h = canvas.height;
  const zip = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());   // "deflate" = zlib format, what Flate expects
  if (typeof CompressionStream === "function") {
    const px = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    const rgb = new Uint8Array(w * h * 3), a = alpha ? new Uint8Array(w * h) : null;
    for (let i = 0, j = 0, q = 0; i < px.length; i += 4, j += 3, q++) { rgb[j] = px[i]; rgb[j + 1] = px[i + 1]; rgb[j + 2] = px[i + 2]; if (a) a[q] = px[i + 3]; }
    return { w, h, data: await zip(rgb), filter: "FlateDecode", alpha: a ? await zip(a) : null };
  }
  const flat = document.createElement("canvas"); flat.width = w; flat.height = h;                // no CompressionStream: JPEG on white
  const fc = flat.getContext("2d"); fc.fillStyle = "#fff"; fc.fillRect(0, 0, w, h); fc.drawImage(canvas, 0, 0);
  const blob = await new Promise((res) => flat.toBlob(res, "image/jpeg", 0.92));
  return { w, h, data: new Uint8Array(await blob.arrayBuffer()), filter: "DCTDecode" };
}
