// The fonts a PDF's text is written in. Text is stored as glyph numbers with a table that says which characters they stand for, so it is
// drawn exactly and still found and copied.

import { glyphlessFont, subsetFont, type FontFile } from "./font-file.ts";
import { num, utf16, type PdfObjects } from "./objects.ts";

const hex = (n: number) => n.toString(16).padStart(4, "0").toUpperCase();

/** The table from codes to characters that search and copy read. */
function toUnicode(codes: ReadonlyMap<number, string>): string {
  const rows = [...codes].filter(([, text]) => text).map(([code, text]) => `<${hex(code)}> <${utf16(text)}>`);
  let list = "";
  for (let i = 0; i < rows.length; i += 100) {
    const some = rows.slice(i, i + 100);
    list += `${some.length} beginbfchar\n${some.join("\n")}\nendbfchar\n`;
  }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${list}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n`;
}

const ascii = (text: string) => new TextEncoder().encode(text);

/** A name of its own for each part of a font, as PDF asks: six letters and a plus. */
function partName(n: number): string {
  let name = "";
  for (let i = 0, left = n; i < 6; i++, left = Math.floor(left / 26)) name = String.fromCharCode(65 + (left % 26)) + name;
  return name;
}

interface Written {
  name: string;
  file: Uint8Array;
  ascent: number;
  descent: number;
  box: readonly number[];
  angle: number;
  widths: string;
  codes: ReadonlyMap<number, string>;
  glyphOfCode: string | Uint8Array;
}

async function writeFont(out: PdfObjects, id: number, font: Written): Promise<void> {
  const file = await out.stream(`/Length1 ${font.file.length}`, font.file);
  const map = typeof font.glyphOfCode === "string" ? font.glyphOfCode : `${await out.stream("", font.glyphOfCode)} 0 R`;
  const unicode = await out.stream("", ascii(toUnicode(font.codes)));
  const descriptor = out.put(
    `<< /Type /FontDescriptor /FontName /${font.name} /Flags 4 /FontBBox [${font.box.map((n) => num(n, 0)).join(" ")}] /ItalicAngle ${font.angle} /Ascent ${num(font.ascent, 0)} /Descent ${num(font.descent, 0)} /CapHeight ${num(font.ascent, 0)} /StemV 80 /FontFile2 ${file} 0 R >>`,
  );
  const inner = out.put(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R ${font.widths} /CIDToGIDMap ${map} >>`);
  out.put(`<< /Type /Font /Subtype /Type0 /BaseFont /${font.name} /Encoding /Identity-H /DescendantFonts [${inner} 0 R] /ToUnicode ${unicode} 0 R >>`, id);
}

export interface PageFont {
  readonly id: number;
  /** Whether anything was written in it. */
  readonly used: boolean;
  write(out: PdfObjects, n: number): Promise<void>;
}

/** A font from a file, of which only the glyphs that were written go along. */
export class TextFont implements PageFont {
  private codes = new Map<number, string>();

  constructor(
    readonly id: number,
    readonly file: FontFile,
    /** Its name as a person would read it in the file's properties. */
    readonly name: string,
  ) {}

  get used(): boolean {
    return this.codes.size > 0;
  }

  has(character: number): boolean {
    return this.file.cmap.has(character);
  }

  /** The glyph codes of a text in hexadecimal, and how wide it is in ems. A character the font has not is left out. */
  encode(text: string): { codes: string; width: number; count: number } {
    let codes = "";
    let width = 0;
    let count = 0;
    for (const char of text) {
      const glyph = this.file.cmap.get(char.codePointAt(0)!);
      if (glyph === undefined) continue;
      // A space that does not break is drawn by the same glyph and is copied as a plain one.
      if (!this.codes.has(glyph)) this.codes.set(glyph, char === "\u00a0" ? " " : char);
      codes += hex(glyph);
      width += this.file.advance(glyph);
      count++;
    }
    return { codes, width: width / this.file.unitsPerEm, count };
  }

  async write(out: PdfObjects, n: number): Promise<void> {
    const { file } = this;
    const em = 1000 / file.unitsPerEm;
    const used = [...this.codes.keys()].sort((a, b) => a - b);
    await writeFont(out, this.id, {
      name: `${partName(n)}+${this.name.replace(/[^\w-]+/g, "")}`,
      file: subsetFont(file, used),
      ascent: file.ascent * em,
      descent: file.descent * em,
      box: file.box.map((v) => v * em),
      angle: file.italicAngle,
      widths: `/DW 0 /W [${used.map((glyph) => `${glyph} [${num(file.advance(glyph) * em, 2)}]`).join(" ")}]`,
      codes: this.codes,
      glyphOfCode: "/Identity",
    });
  }
}

/** The font of text that is there to be found and copied but not seen: every character is an empty glyph half an em wide. */
export class HiddenFont implements PageFont {
  private codes = new Map<string, number>();

  constructor(readonly id: number) {}

  get used(): boolean {
    return this.codes.size > 0;
  }

  encode(text: string): { codes: string; count: number } {
    let codes = "";
    let count = 0;
    for (const char of text) {
      let code = this.codes.get(char);
      if (code === undefined) this.codes.set(char, (code = Math.min(this.codes.size + 1, 0xffff)));
      codes += hex(code);
      count++;
    }
    return { codes, count };
  }

  async write(out: PdfObjects, n: number): Promise<void> {
    const map = new Uint8Array((this.codes.size + 1) * 2);
    for (let i = 1; i < map.length; i += 2) map[i] = 1;
    await writeFont(out, this.id, { name: `${partName(n)}+Hidden`, file: glyphlessFont(), ascent: 800, descent: -200, box: [0, 0, 500, 1000], angle: 0, widths: "/DW 500", codes: new Map([...this.codes].map(([text, code]) => [code, text])), glyphOfCode: map });
  }
}
