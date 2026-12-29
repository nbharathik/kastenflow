// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import { u32 } from "./bytes.ts";
import { PdfDocument } from "./document.ts";
import { glyphlessFont, readFontFile, subsetFont } from "./font-file.ts";
import { packedPng } from "./images.ts";
import { svgPath } from "./svg-path.ts";

const require = createRequire(import.meta.url);
const inter = () => new Uint8Array(readFileSync(require.resolve("@fontsource/inter/files/inter-latin-400-normal.woff")));
const text = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

function sumOf(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + u32(bytes, i)) >>> 0;
  return sum;
}

describe("fonts", () => {
  it("reads a WOFF and keeps only the glyphs that are used", async () => {
    const font = (await readFontFile(inter()))!;
    const glyph = font.cmap.get(0xe9)!;
    expect(glyph).toBeGreaterThan(0);
    expect(font.advance(glyph)).toBeGreaterThan(0);
    const small = subsetFont(font, [glyph]);
    expect(small.length).toBeLessThan(font.tables.get("glyf")!.length);
    expect(sumOf(small)).toBe(0xb1b0afba);
  });

  it("makes a font that draws nothing", () => {
    expect(sumOf(glyphlessFont())).toBe(0xb1b0afba);
  });
});

describe("a document", () => {
  it("holds text, hidden words, links, bookmarks and tags", async () => {
    const pdf = new PdfDocument({ title: "Æbler (1)", lang: "da", plain: true });
    const page = pdf.addPage(600, 800, 0.75);
    const font = (await pdf.font(inter(), "Inter"))!;
    const heading = pdf.structure!.add("H1");
    page.tagged(heading, () => page.text(font, 20, 40, [0, 0, 0, 1], [{ text: "Hi ", x: 10 }, { text: "you", x: 60 }]));
    page.tagged(pdf.structure!.add("Figure", "A map"), () => page.hiddenText([{ text: "漢😀", x: 0, y: 0, w: 100, h: 20 }]));
    page.link({ x: 0, y: 0, w: 10, h: 10 }, { url: "https://example.com/ø" });
    pdf.outline([{ title: "One", page, y: 0, children: [{ title: "Two", page, y: 100 }] }]);
    const file = text(await pdf.finish());
    expect(file).toContain("/Title <FEFF00C6");
    expect(file).toContain("/Lang (da)");
    expect(file).toContain("/DisplayDocTitle true");
    expect(file).toContain("/URI (https://example.com/%C3%B8)");
    expect(file).toContain("/S /H1");
    expect(file).toContain("/Alt (A map)");
    expect(file).toContain("<D83DDE00>");
    // Two words of an em each a half wide, stretched over a hundred units.
    expect(file).toContain("500 Tz");
    expect(file).toMatch(/\/XYZ 0 725 null/);
  });

  it("finds every object in the table of a file that is not packed", async () => {
    const pdf = new PdfDocument({ title: "x", plain: true });
    pdf.addPage(100, 100);
    const file = text(await pdf.finish());
    const table = Number(/startxref\n(\d+)/.exec(file)![1]);
    const rows = file.slice(table).split("\n").slice(3);
    rows.forEach((row, i) => {
      if (row.endsWith(" n ")) expect(file.slice(Number(row.slice(0, 10)))).toMatch(new RegExp(`^${i + 1} 0 obj`));
    });
  });
});

describe("pictures and paths", () => {
  it("leaves a see-through PNG to be drawn", () => {
    const png = new Uint8Array(40);
    png.set([0x89, 0x50, 0x4e, 0x47]);
    png[24] = 8;
    png[25] = 6;
    expect(packedPng(png)).toBeNull();
  });

  it("turns every kind of line into the two a PDF knows", () => {
    expect(svgPath("M10 10h5v5l-5 0z")).toBe("10 10 m 15 10 l 15 15 l 10 15 l h");
    expect(svgPath("m1 1 2 2q3 0 3 3")).toBe("1 1 m 3 3 l 5 3 6 4 6 6 c");
    expect(svgPath("M0 0a5 5 0 0110 0")).toMatch(/^0 0 m .* 5 -5 c .* 10 0 c$/);
  });
});
