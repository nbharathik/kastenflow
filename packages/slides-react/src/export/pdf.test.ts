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
    expect(offsets).toHaveLength(8);
    offsets.forEach((offset, i) => expect(file.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});
