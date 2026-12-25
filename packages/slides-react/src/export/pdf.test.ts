import { describe, expect, it } from "vitest";

import { pdfOf } from "./pdf.ts";

const page = { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), w: 2880, h: 1620 };
const text = (bytes: Uint8Array): string => new TextDecoder("latin1").decode(bytes);

describe("a PDF of slides", () => {
  it("has one page of the slide's own size for each slide, filled by its picture", () => {
    const file = text(pdfOf([page, page, page], 960, 540));
    expect(file.startsWith("%PDF-1.4")).toBe(true);
    expect(file.match(/\/Type \/Page /g)).toHaveLength(3);
    expect(file.match(/\/MediaBox \[0 0 960 540\]/g)).toHaveLength(3);
    expect(file).toContain("q 960 0 0 540 0 0 cm /S Do Q");
    expect(file).toContain("/Width 2880 /Height 1620");
    expect(file.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("points at its objects and its table exactly", () => {
    const file = text(pdfOf([page, page], 960, 540));
    const table = Number(/startxref\n(\d+)/.exec(file)?.[1]);
    expect(file.slice(table, table + 4)).toBe("xref");
    const offsets = [...file.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(10);
    offsets.forEach((offset, i) => expect(file.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it("holds the words invisibly, says which characters they are, and knows its title and language", () => {
    const word = { text: "Größe", x: 10, y: 20, w: 50, h: 10 };
    const file = text(pdfOf([{ ...page, words: [word, { ...word, text: "eö" }] }], 960, 540, { title: "Ü", language: "de" }));
    expect(file).toContain("3 Tr");
    expect(file).toMatch(/<0102030405> Tj/);
    expect(file).toMatch(/<0503> Tj/);
    expect(file).toContain("<03> <00F6>");
    expect(file).toContain("/Title <FEFF00DC>");
    expect(file).toContain("/Lang (de)");
  });

  it("begins another font when one has no codes left", () => {
    const letters = Array.from({ length: 300 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join("");
    const file = text(pdfOf([{ ...page, words: [{ text: letters, x: 0, y: 0, w: 300, h: 10 }] }], 960, 540));
    expect(file.match(/\/Subtype \/Type3/g)).toHaveLength(2);
    expect(file).toContain("/F1 8 Tf");
  });

  it("goes to a web address and to a page, and lists the bookmarks in order", () => {
    const box = { x: 100, y: 40, w: 200, h: 20 };
    const file = text(pdfOf([{ ...page, links: [{ ...box, to: "https://example.com/a(b)" }, { ...box, to: 1 }, { ...box, to: 7 }] }, page], 960, 540, { bookmarks: [{ title: "One", page: 0 }, { title: "Two", page: 1 }] }));
    expect(file).toContain("/Rect [100 480 300 500] /A << /S /URI /URI (https://example.com/a\\(b\\)) >>");
    expect(file.match(/\/Subtype \/Link/g)).toHaveLength(2);
    expect(file).toMatch(/\/Type \/Outlines .*\/Count 2/);
    expect(file.match(/ \/Next /g)).toHaveLength(1);
  });
});

describe("a tagged PDF", () => {
  const word = { x: 10, y: 20, w: 50, h: 10 };
  const file = text(pdfOf([{ ...page, words: [{ ...word, text: "b", part: 1 }, { ...word, text: "a", part: 0 }, { ...word, text: "7" }], parts: [{ role: "H1" }, { role: "P" }, { role: "Figure", alt: "A chart" }] }, page], 960, 540));

  it("says its title, its text and its pictures in the order they are read", () => {
    expect(file).toContain("/MarkInfo << /Marked true >>");
    expect(file.indexOf("/H1 << /MCID 0 >> BDC")).toBeLessThan(file.indexOf("/P << /MCID 1 >> BDC"));
    expect(file).toMatch(/\/S \/Figure \/P \d+ 0 R \/Pg \d+ 0 R \/K 2 \/Alt <FEFF0041/);
    expect(file.match(/BDC|BMC/g)?.length).toBe(file.match(/EMC/g)?.length);
    expect(file).toMatch(/\/ParentTree << \/Nums \[0 \[\d+ 0 R \d+ 0 R \d+ 0 R\] 1 \[\]\] >>/);
  });

  it("points at its objects exactly", () => {
    const table = Number(/startxref\n(\d+)/.exec(file)?.[1]);
    const offsets = [...file.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((offset, i) => expect(file.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});
