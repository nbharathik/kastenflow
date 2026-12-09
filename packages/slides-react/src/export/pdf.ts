// A PDF as PowerPoint makes one: every page is one slide, edge to edge, at the slide's own size, and nothing else. Each page holds a
// picture of the slide, drawn by the renderer the editor uses, so no print dialog can add a date, an address, margins or page
// numbers, or leave the colours out. The file is written here: a page, a picture and the table that finds them.

import { loadImage } from "./raster.ts";

/** One page's picture, as JPEG bytes and its size in pixels. */
export interface JpegPage {
  jpeg: Uint8Array;
  w: number;
  h: number;
}

/** The file for these pages, each `width` x `height` points (a slide of 960 x 540 units is PowerPoint's wide page). */
export function pdfOf(pages: readonly JpegPage[], width: number, height: number): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const put = (part: string | Uint8Array): void => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string, stream?: Uint8Array): void => {
    offsets[id] = length;
    put(`${id} 0 obj\n${body}\n`);
    if (stream) {
      put("stream\n");
      put(stream);
      put("\nendstream\n");
    }
    put("endobj\n");
  };

  // The second line is bytes above 127, which tells programs the file is not plain text.
  put("%PDF-1.4\n");
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  // Objects: 1 the catalogue, 2 the list of pages, then a page, its drawing and its picture for each slide.
  const pageId = (i: number): number => 3 + i * 3;
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`);
  pages.forEach((page, i) => {
    const id = pageId(i);
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /S ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    const draw = encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /S Do Q`);
    object(id + 1, `<< /Length ${draw.length} >>`, draw);
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${page.w} /Height ${page.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>`, page.jpeg);
  });

  const count = 3 + pages.length * 3;
  const table = length;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) put(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);

  const file = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}

/** A slide's PNG as the JPEG a PDF can hold, on white; null when this browser cannot make one. */
export async function jpegOf(png: Uint8Array): Promise<JpegPage | null> {
  const url = URL.createObjectURL(new Blob([png as BlobPart], { type: "image/png" }));
  try {
    const image = await loadImage(url);
    if (!image) return null;
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.94));
    return blob ? { jpeg: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height } : null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
