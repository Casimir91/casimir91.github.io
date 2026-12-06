/* Ardesia: minimal multi-page PDF writer (no dependencies).
   Each page is one raster image: raw RGB compressed with Flate (lossless, sharp lines)
   or, where CompressionStream is missing, a JPEG.
   pages: [{ w, h, data: Uint8Array, filter: "FlateDecode" | "DCTDecode" }]  (w,h in pixels)
   → Blob (application/pdf). The PDF page is 960 pt wide, same proportions as the image. */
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

  push("%PDF-1.4\n");
  const kids = pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ");
  const infoN = 3 + 3 * pages.length;
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  pages.forEach((p, i) => {
    const pg = 3 + 3 * i, ct = pg + 1, im = pg + 2;
    const W = widthPt, H = +(widthPt * p.h / p.w).toFixed(2);
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    const content = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`);
    streamObj(ct, "", content);
    streamObj(im, `/Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${p.filter}`, p.data);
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

/* canvas → page entry for buildPdf */
export async function canvasToPdfPage(canvas) {
  const w = canvas.width, h = canvas.height;
  if (typeof CompressionStream === "function") {
    const px = canvas.getContext("2d").getImageData(0, 0, w, h).data;
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < px.length; i += 4, j += 3) { rgb[j] = px[i]; rgb[j + 1] = px[i + 1]; rgb[j + 2] = px[i + 2]; }
    const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"));   // "deflate" = zlib format, what Flate expects
    const data = new Uint8Array(await new Response(stream).arrayBuffer());
    return { w, h, data, filter: "FlateDecode" };
  }
  const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.92));
  return { w, h, data: new Uint8Array(await blob.arrayBuffer()), filter: "DCTDecode" };
}
