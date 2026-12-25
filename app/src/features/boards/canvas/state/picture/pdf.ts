// The smallest PDF that holds pictures: one JPEG on each page, the page as
// large as the picture. The PDF names nothing outside itself.

export interface PdfPage {
  jpeg: Uint8Array;
  /** The picture's size in pixels. */
  pixels: { width: number; height: number };
  /** The page's size in points (1/72 inch). */
  points: { width: number; height: number };
}

/** The longest side a page may have, in points (what PDF readers accept). */
export const LONGEST_PAGE = 14_400;

/** A PDF's text as UTF-16, which holds every letter. */
const utf16 = (text: string) => `<FEFF${[...text].flatMap((letter) => letter.split("")).map((unit) => unit.charCodeAt(0).toString(16).padStart(4, "0")).join("")}>`;

export function pdfOf(title: string, pages: readonly PdfPage[]): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const starts: number[] = [];
  let length = 0;
  const put = (piece: string | Uint8Array) => {
    const bytes = typeof piece === "string" ? encoder.encode(piece) : piece;
    parts.push(bytes);
    length += bytes.length;
  };
  /** Objects are numbered from 1 in the order they are written. */
  const object = (body: string, stream?: Uint8Array) => {
    starts.push(length);
    put(`${starts.length} 0 obj\n${body}\n`);
    if (stream) {
      put("stream\n");
      put(stream);
      put("\nendstream\n");
    }
    put("endobj\n");
  };
  // 1 is the catalogue, 2 the list of pages, 3 the title; each page is then three objects.
  const first = (page: number) => 4 + page * 3;
  put("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(" ")}] >>`);
  object(`<< /Title ${utf16(title)} >>`);
  pages.forEach(({ jpeg, pixels, points }, i) => {
    const [w, h] = [points.width.toFixed(2), points.height.toFixed(2)];
    const content = encoder.encode(`q ${w} 0 0 ${h} 0 0 cm /Picture Do Q`);
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${first(i) + 1} 0 R /Resources << /XObject << /Picture ${first(i) + 2} 0 R >> >> >>`);
    object(`<< /Length ${content.length} >>`, content);
    object(`<< /Type /XObject /Subtype /Image /Width ${pixels.width} /Height ${pixels.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  });
  const table = length;
  put(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${starts.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
