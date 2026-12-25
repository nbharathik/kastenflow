// A PDF as PowerPoint makes one: every page is one slide, edge to edge, at the slide's own size, and nothing else. Each page holds a
// picture of the slide, drawn by the renderer the editor uses, so no print dialog can add a date, an address, margins or page
// numbers, or leave the colours out. Over the picture lie the slide's words, invisible: they can be found, selected, copied and read
// aloud. They are tagged: a title as a heading, a picture by its description, all in the order the slide is read. Links can be clicked, the slides are listed as bookmarks, and the file knows its title and its language.

/** A place on a page, in points from its top left corner. */
export interface PdfBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfWord extends PdfBox {
  text: string;
  /** Which part of the page it belongs to, by its place in `parts`; a word of none (a footer, a page number) is not read. */
  part?: number;
}

/** One thing on a page as a screen reader is told of it, in the order they are read. */
export interface PdfPart {
  role: "H1" | "P" | "Figure";
  /** What it shows, for a picture, or a title the slide does not draw. */
  alt?: string;
}

/** Something on a page that can be clicked: a web address, or another page of the file (from 0). */
export interface PdfLink extends PdfBox {
  to: string | number;
}

/** One page: its picture, as JPEG bytes and its size in pixels, and what lies over it. */
export interface PdfPage {
  jpeg: Uint8Array;
  w: number;
  h: number;
  words?: readonly PdfWord[];
  links?: readonly PdfLink[];
  /** What is on it, in reading order. With any, the file is a tagged one. */
  parts?: readonly PdfPart[];
}

export interface PdfAbout {
  title?: string;
  /** Such as `en` or `de`; left out when it is not known. */
  language?: string | null;
  bookmarks?: readonly { title: string; page: number }[];
}

const encoder = new TextEncoder();
const num = (value: number): string => String(Math.round(value * 100) / 100);
const hex = (value: number, digits: number): string => value.toString(16).toUpperCase().padStart(digits, "0");
const utf16 = (text: string): string => Array.from({ length: text.length }, (_, i) => hex(text.charCodeAt(i), 4)).join("");
/** Text for people (a title, a bookmark) in any script. */
const words = (text: string): string => `<FEFF${utf16(text)}>`;
/** An address: ASCII, with the characters that would end the string escaped. */
const address = (url: string): string => `(${encodeURI(decodeSafely(url)).replace(/[\\()]/g, "\\$&")})`;

function decodeSafely(url: string): string {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}

/** How many characters one font of the hidden words can have. */
const CODES = 255;

/**
 * The fonts of the hidden words. Their letters are empty and all as wide as they are high, so nothing is drawn and no font file is needed;
 * each font says which character each of its codes stands for, which is what a program that searches or copies reads.
 */
class HiddenFonts {
  private readonly codes = new Map<string, number>();
  private readonly characters: string[] = [];

  private codeOf(character: string): number {
    const known = this.codes.get(character);
    if (known !== undefined) return known;
    const code = this.characters.push(character) - 1;
    this.codes.set(character, code);
    return code;
  }

  /** Draws one word in its box: each stretch of it that one font has, side by side. */
  draw({ text, x, y, w, h }: PdfWord, height: number): string {
    const all = Array.from(text, (character) => this.codeOf(character));
    const size = Math.max(h * 0.8, 1);
    const each = w / all.length;
    const baseline = num(height - y - h * 0.78);
    let out = "";
    for (let start = 0; start < all.length; ) {
      const font = Math.floor((all[start] as number) / CODES);
      let end = start + 1;
      while (end < all.length && Math.floor((all[end] as number) / CODES) === font) end++;
      const codes = all.slice(start, end).map((code) => hex((code % CODES) + 1, 2));
      out += `/F${font} ${num(size)} Tf ${num((each / size) * 100)} Tz 1 0 0 1 ${num(x + start * each)} ${baseline} Tm <${codes.join("")}> Tj\n`;
      start = end;
    }
    return out;
  }

  /** The characters of each font, in the order of their codes. */
  get fonts(): string[][] {
    return Array.from({ length: Math.ceil(this.characters.length / CODES) }, (_, i) => this.characters.slice(i * CODES, (i + 1) * CODES));
  }
}

/** Which character each code of a font stands for, in the form PDF readers ask for. */
function meaningOf(characters: readonly string[]): string {
  const rows = characters.map((character, i) => `<${hex(i + 1, 2)}> <${utf16(character)}>`);
  const blocks: string[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const part = rows.slice(i, i + 100);
    blocks.push(`${part.length} beginbfchar\n${part.join("\n")}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

/** The parts of a file, written one after the other, and where each object of it begins. */
class Writer {
  private readonly parts: Uint8Array[] = [];
  private readonly offsets: number[] = [];
  private length = 0;
  private last = 0;

  /** The number of an object that is written later. */
  next(): number {
    return ++this.last;
  }

  put(part: string | Uint8Array): void {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    this.parts.push(bytes);
    this.length += bytes.length;
  }

  object(id: number, body: string): void {
    this.offsets[id] = this.length;
    this.put(`${id} 0 obj\n${body}\nendobj\n`);
  }

  stream(id: number, about: string, content: string | Uint8Array): void {
    const bytes = typeof content === "string" ? encoder.encode(content) : content;
    this.offsets[id] = this.length;
    this.put(`${id} 0 obj\n<< ${about}/Length ${bytes.length} >>\nstream\n`);
    this.put(bytes);
    this.put("\nendstream\nendobj\n");
  }

  end(root: number, info: number): Uint8Array {
    const table = this.length;
    this.put(`xref\n0 ${this.last + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= this.last; id++) this.put(`${String(this.offsets[id]).padStart(10, "0")} 00000 n \n`);
    this.put(`trailer\n<< /Size ${this.last + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`);
    const file = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      file.set(part, at);
      at += part.length;
    }
    return file;
  }
}

/** What the file is made of, for a screen reader: a document, a section for each page, and the page's parts in the order they are read. */
function writeTags(out: Writer, tree: number, pages: readonly PdfPage[], ids: readonly number[]): void {
  const whole = out.next();
  const sections = pages.map(() => out.next());
  const refs = (list: readonly number[]): string => `[${list.map((id) => `${id} 0 R`).join(" ")}]`;
  const byPage = pages.map((page, i) =>
    (page.parts ?? []).map((part, n) => {
      const id = out.next();
      const alt = part.alt ? ` /Alt ${words(part.alt)}` : "";
      out.object(id, `<< /Type /StructElem /S /${part.role} /P ${sections[i]} 0 R /Pg ${ids[i]} 0 R /K ${n}${alt} >>`);
      return id;
    }),
  );
  sections.forEach((id, i) => out.object(id, `<< /Type /StructElem /S /Sect /P ${whole} 0 R /K ${refs(byPage[i] ?? [])} >>`));
  out.object(whole, `<< /Type /StructElem /S /Document /P ${tree} 0 R /K ${refs(sections)} >>`);
  // The way back, from a mark on a page to its part.
  const nums = byPage.map((parts, i) => `${i} ${refs(parts)}`).join(" ");
  out.object(tree, `<< /Type /StructTreeRoot /K ${whole} 0 R /ParentTree << /Nums [${nums}] >> /ParentTreeNextKey ${pages.length} >>`);
}

/** The file for these pages, each `width` x `height` points (a slide of 960 x 540 units is PowerPoint's wide page). */
export function pdfOf(pages: readonly PdfPage[], width: number, height: number, about: PdfAbout = {}): Uint8Array {
  const out = new Writer();
  const hidden = new HiddenFonts();
  const [root, list, info, fonts] = [out.next(), out.next(), out.next(), out.next()];
  const ids = pages.map(() => out.next());
  const marks = (about.bookmarks ?? []).filter((mark) => ids[mark.page] !== undefined);

  // The second line is bytes above 127, which tells programs the file is not plain text.
  out.put("%PDF-1.4\n");
  out.put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const tagged = pages.some((page) => page.parts?.length);
  const tree = tagged ? out.next() : 0;
  const tags = tagged ? ` /MarkInfo << /Marked true >> /StructTreeRoot ${tree} 0 R` : "";
  const outline = marks.length > 0 ? out.next() : 0;
  const show = marks.length > 0 ? ` /Outlines ${outline} 0 R /PageMode /UseOutlines` : "";
  const language = about.language ? ` /Lang (${about.language.replace(/[^A-Za-z0-9-]/g, "")})` : "";
  out.object(root, `<< /Type /Catalog /Pages ${list} 0 R /ViewerPreferences << /DisplayDocTitle true >>${language}${tags}${show} >>`);
  out.object(list, `<< /Type /Pages /Count ${pages.length} /Kids [${ids.map((id) => `${id} 0 R`).join(" ")}] >>`);
  out.object(info, `<< /Title ${words(about.title ?? "")} /Creator (KastenFlow) /Producer (KastenFlow) >>`);

  pages.forEach((page, i) => {
    const [content, picture] = [out.next(), out.next()];
    const links = (page.links ?? []).flatMap(({ to, x, y, w, h }) => {
      const goes = typeof to === "string" ? `/A << /S /URI /URI ${address(to)} >>` : ids[to] === undefined ? null : `/Dest [${ids[to]} 0 R /Fit]`;
      return goes ? [`<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${num(x)} ${num(height - y - h)} ${num(x + w)} ${num(height - y)}] ${goes} >>`] : [];
    });
    const annots = links.length > 0 ? ` /Annots [${links.join(" ")}]` : "";
    out.object(ids[i] as number, `<< /Type /Page /Parent ${list} 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /S ${picture} 0 R >> /Font ${fonts} 0 R >> /Contents ${content} 0 R${annots}${tagged ? ` /StructParents ${i} /Tabs /S` : ""} >>`);
    const all = (page.words ?? []).filter((word) => word.text !== "" && word.w > 0 && word.h > 0);
    const drawn = (list: readonly PdfWord[]): string => list.map((word) => hidden.draw(word, height)).join("");
    const picked = `q ${width} 0 0 ${height} 0 0 cm /S Do Q`;
    if (tagged) {
      // The picture shows what the parts say, so it is not read itself; each part is numbered as the tree below names it.
      const parts = (page.parts ?? []).map((part, n) => `/${part.role} << /MCID ${n} >> BDC\n${drawn(all.filter((word) => word.part === n))}EMC\n`);
      const rest = all.filter((word) => word.part === undefined);
      const beside = rest.length > 0 ? `/Artifact BMC\n${drawn(rest)}EMC\n` : "";
      out.stream(content, "", `/Artifact BMC\n${picked}\nEMC\nBT\n3 Tr\n${parts.join("")}${beside}ET`);
    } else {
      const text = drawn(all);
      out.stream(content, "", `${picked}${text ? `\nBT\n3 Tr\n${text}ET` : ""}`);
    }
    out.stream(picture, `/Type /XObject /Subtype /Image /Width ${page.w} /Height ${page.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode `, page.jpeg);
  });

  if (tagged) writeTags(out, tree, pages, ids);

  if (outline > 0) {
    const entries = marks.map(() => out.next());
    out.object(outline, `<< /Type /Outlines /First ${entries[0]} 0 R /Last ${entries.at(-1)} 0 R /Count ${entries.length} >>`);
    marks.forEach((mark, i) => {
      const beside = `${i > 0 ? ` /Prev ${entries[i - 1]} 0 R` : ""}${i < entries.length - 1 ? ` /Next ${entries[i + 1]} 0 R` : ""}`;
      out.object(entries[i] as number, `<< /Title ${words(mark.title)} /Parent ${outline} 0 R${beside} /Dest [${ids[mark.page]} 0 R /Fit] >>`);
    });
  }

  const sets = hidden.fonts;
  const letter = sets.length > 0 ? out.next() : 0;
  if (letter > 0) out.stream(letter, "", "1000 0 d0");
  const written = sets.map((characters) => {
    const [font, meaning] = [out.next(), out.next()];
    const names = characters.map((_, i) => `/c${i + 1}`);
    const letters = names.map((name) => `${name} ${letter} 0 R`).join(" ");
    const widths = characters.map(() => 1000).join(" ");
    out.object(
      font,
      `<< /Type /Font /Subtype /Type3 /FontBBox [0 -220 1000 780] /FontMatrix [0.001 0 0 0.001 0 0] /Resources << >> /FirstChar 1 /LastChar ${characters.length} /Widths [${widths}] /Encoding << /Type /Encoding /Differences [1 ${names.join(" ")}] >> /CharProcs << ${letters} >> /ToUnicode ${meaning} 0 R >>`,
    );
    out.stream(meaning, "", meaningOf(characters));
    return font;
  });
  out.object(fonts, `<< ${written.map((font, i) => `/F${i} ${font} 0 R`).join(" ")} >>`);
  return out.end(root, info);
}
