// The smallest PDF that holds pictures: one JPEG on each page, the page as
// large as the picture, and its words unseen over it. The PDF names nothing outside itself.

export interface PdfPage {
  jpeg: Uint8Array;
  /** The picture's size in pixels. */
  pixels: { width: number; height: number };
  /** The page's size in points (1/72 inch). */
  points: { width: number; height: number };
  /** The words on it, laid unseen over the picture so they can be found, selected and read aloud. */
  words?: readonly PdfWords[];
}

/** One line of text: where it starts, on its base line from the page's bottom left, its size and how wide it is drawn, in points. */
export interface PdfWords {
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
}

/** The longest side a page may have, in points (what PDF readers accept). */
export const LONGEST_PAGE = 14_400;

/** A PDF's text as UTF-16, which holds every letter. */
const hex = (text: string) => [...text].flatMap((letter) => letter.split("")).map((unit) => unit.charCodeAt(0).toString(16).padStart(4, "0")).join("");
const utf16 = (text: string) => `<FEFF${hex(text)}>`;

/** Every letter of the unseen font is this wide, in thousandths of its size; each line is stretched to the width it is drawn with. */
const LETTER = 500;

/** The letters past the first 65 536 (emoji, mostly) that `words` have, each with a code of its own from the private ones. */
function farLetters(words: readonly PdfWords[]): Map<string, string> {
  const far = new Set(words.flatMap(({ text }) => [...text].filter((letter) => letter.length > 1)));
  return new Map([...far].slice(0, PRIVATE_BYTES * 256).map((letter, i) => [letter, String.fromCharCode(PRIVATE_FROM * 256 + i)]));
}

/** The high bytes of Unicode's private codes: E0 to F8. */
const PRIVATE_FROM = 0xe0;
const PRIVATE_BYTES = 25;

function line({ text: drawn, x, y, size, width }: PdfWords, far: ReadonlyMap<string, string>): string {
  const text = [...drawn].map((letter) => far.get(letter) ?? letter).join("");
  const plain = (text.length * LETTER * size) / 1000;
  return `${size.toFixed(2)} 0 0 ${size.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} Tm ${((width / plain) * 100).toFixed(2)} Tz <${hex(text)}> Tj`;
}

/** Text that is there and not painted (3 Tr). */
const unseen = (words: readonly PdfWords[], far: ReadonlyMap<string, string>) => (words.length === 0 ? "" : `\nBT /Words 1 Tf 3 Tr\n${words.filter((w) => w.text).map((w) => line(w, far)).join("\n")}\nET`);

/** Says that the font's codes are Unicode itself, so any language can be found. A range may not cross a high byte, a block holds 100. */
function unicodeMap(far: ReadonlyMap<string, string>): string {
  const byte = (at: number) => at.toString(16).padStart(2, "0");
  const own = Array.from({ length: 256 }, (_, i) => i).filter((i) => i < PRIVATE_FROM || i >= PRIVATE_FROM + PRIVATE_BYTES);
  const inBlocks = (kind: string, rows: readonly string[]) => Array.from({ length: Math.ceil(rows.length / 100) }, (_, i) => rows.slice(i * 100, i * 100 + 100)).map((some) => `${some.length} beginbf${kind}\n${some.join("\n")}\nendbf${kind}`);
  const blocks = [...inBlocks("range", own.map((i) => `<${byte(i)}00> <${byte(i)}FF> <${byte(i)}00>`)), ...inBlocks("char", [...far].map(([letter, code]) => `<${hex(code)}> <${hex(letter)}>`))];
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

export function pdfOf(title: string, pages: readonly PdfPage[]): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const far = farLetters(pages.flatMap((page) => page.words ?? []));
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
  // 1 is the catalogue, 2 the list of pages, 3 the title, 4 to 7 the font of the unseen words; each page is then three objects.
  const first = (page: number) => 8 + page * 3;
  put("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(" ")}] >>`);
  object(`<< /Title ${utf16(title)} >>`);
  object("<< /Type /Font /Subtype /Type0 /BaseFont /Helvetica /Encoding /Identity-H /DescendantFonts [5 0 R] /ToUnicode 7 0 R >>");
  object(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Helvetica /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 6 0 R /DW ${LETTER} >>`);
  object("<< /Type /FontDescriptor /FontName /Helvetica /Flags 32 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>");
  const map = encoder.encode(unicodeMap(far));
  object(`<< /Length ${map.length} >>`, map);
  pages.forEach(({ jpeg, pixels, points, words = [] }, i) => {
    const [w, h] = [points.width.toFixed(2), points.height.toFixed(2)];
    const content = encoder.encode(`q ${w} 0 0 ${h} 0 0 cm /Picture Do Q${unseen(words, far)}`);
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${first(i) + 1} 0 R /Resources << /Font << /Words 4 0 R >> /XObject << /Picture ${first(i) + 2} 0 R >> >> >>`);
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
