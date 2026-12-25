import { describe, expect, it } from "vitest";

import type { PageWord } from "./page-text.ts";
import { blocksOf, pdfOf, type SlidePage } from "./pdf.ts";

const page = { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), w: 2880, h: 1620 };
const text = (bytes: Uint8Array): string => new TextDecoder("latin1").decode(bytes);
const about = { title: "Tool use", plain: true };
const box = { x: 10, y: 20, w: 40, h: 12 };
const word = (said: string, then: PageWord["then"] = "space"): PageWord => ({ ...box, text: said, then });

describe("a PDF of slides", () => {
  it("has one page of the slide's own size for each slide, filled by its picture", async () => {
    const file = text(await pdfOf([page, page, page], 960, 540, about));
    expect(file.startsWith("%PDF-1.")).toBe(true);
    expect(file.match(/\/Type \/Page /g)).toHaveLength(3);
    expect(file.match(/\/MediaBox \[0 0 960 540\]/g)).toHaveLength(3);
    // The page counts from the top, so the picture is turned over with it.
    expect(file).toMatch(/1 0 0 -1 0 540 cm\n[^]*?q 960 0 0 -540 0 540 cm \/I\d+ Do Q/);
    expect(file).toContain("/Width 2880 /Height 1620");
    expect(file.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("points at its objects and its table exactly", async () => {
    const file = text(await pdfOf([page, page], 960, 540, about));
    const table = Number(/startxref\n(\d+)/.exec(file)?.[1]);
    expect(file.slice(table, table + 4)).toBe("xref");
    const offsets = [...file.slice(table).matchAll(/^(\d{10}) 00000 n ?$/gm)].map((m) => Number(m[1]));
    expect(offsets.length).toBeGreaterThanOrEqual(8);
    offsets.forEach((offset, i) => expect(file.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it("holds the words, the links, the language and the titles as bookmarks under their part", async () => {
    const pages: SlidePage[] = [
      { ...page, slide: "a", title: "Hello", text: { words: [word("Hello", "block"), word("there")], links: [{ ...box, href: "https://example.org/x" }, { ...box, href: "slide:b" }, { ...box, href: "page:Home" }], figures: [{ ...box, alt: "A garden" }] } },
      { ...page, slide: "b", title: "Second", text: null },
      { ...page, slide: "b", title: "Second", text: null },
    ];
    const file = text(await pdfOf(pages, 960, 540, { ...about, lang: "da", sections: [{ title: "Part one", startsAt: "a" }] } as never));
    expect(file.match(/ 3 Tr/g)).toHaveLength(2);
    expect(file).toContain("(https://example.org/x)");
    expect(file.match(/\/Subtype \/Link/g)).toHaveLength(2);
    expect(file).toMatch(/\/Dest \[\d+ 0 R \/XYZ/);
    expect(file).toContain("/Lang (da)");
    expect(file).toContain("(A garden)");
    expect(file.match(/\/Title \((?:Part one|Hello|Second)\)/g)).toEqual(expect.arrayContaining(["/Title (Part one)", "/Title (Hello)", "/Title (Second)"]));
    expect(file.match(/\/Title \(Second\)/g)).toHaveLength(1);
  });
});

it("parts words where one paragraph, cell or line of code ends", () => {
  expect(blocksOf([word("a"), word("b", "block"), word("c", "line"), word("d")]).map((block) => block.map((one) => one.text))).toEqual([["a", "b"], ["c", "d"]]);
});
