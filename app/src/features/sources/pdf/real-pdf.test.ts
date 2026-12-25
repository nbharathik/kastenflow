// @vitest-environment node
// The words and marks of real files, through pdf.js itself: the sample paper,
// and a small PDF written here with what line ends and columns do.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { afterEach, describe, expect, it } from "vitest";

import { marksInFile } from "./marks-from-file";
import { readWords, rectsOf, textInRects } from "./words";

const open: PDFDocumentProxy[] = [];
async function load(data: Uint8Array): Promise<PDFDocumentProxy> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data, verbosity: 0 }).promise;
  open.push(doc);
  return doc;
}
afterEach(() => Promise.all(open.splice(0).map((doc) => doc.loadingTask.destroy())));

/** A PDF of one page that draws `content` in Helvetica, with `annotations`. */
function tiny(content: string, ...annotations: string[]): Uint8Array {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>/Annots[${annotations.map((_, i) => `${6 + i} 0 R`).join(" ")}]>>`,
    `<</Length ${content.length}>>stream\n${content}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...annotations,
  ];
  let file = "%PDF-1.7\n";
  const at = objects.map((object, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj${object}endobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return new TextEncoder().encode(file);
}
const line = (x: number, y: number, words: string, size = 11) => `BT /F ${size} Tf 1 0 0 1 ${x} ${y} Tm (${words}) Tj ET`;

describe("a real PDF", () => {
  it("gives the sample's words with a space at each line's end", async () => {
    const doc = await load(new Uint8Array(readFileSync(join(import.meta.dirname, "../../../../../fixtures/dev-vault/sources/paper-with-figures.pdf"))));
    const words = await readWords(doc, 1);
    expect(words.text).toContain("Written for the Kasten dev vault. Abstract Notes are worth most when the figures they rest on can be found again. This short sample paper");
    for (const quote of ["dev vault. Abstract Notes are worth", "found again. This short", "three figures", "cut out and cite"]) {
      const from = words.text.indexOf(quote);
      expect(textInRects(words, rectsOf(words, from, from + quote.length))).toBe(quote);
    }
  });

  it("reads split words, columns, kerning and raised numbers", async () => {
    const page = [
      line(72, 700, "The left column has an exam-"),
      line(72, 686, "ple and a well-known"),
      line(72, 672, "fact"),
      line(93, 677, "2", 7),
      line(320, 700, "The right column"),
      "BT /F 11 Tf 1 0 0 1 320 686 Tm [(is ke) 60 (rn) -40 (ed)] TJ ET",
    ].join("\n");
    expect((await readWords(await load(tiny(page)), 1)).text).toBe("The left column has an example and a well-known fact2 The right column is kerned");
  });

  it("gives the marks another app made", async () => {
    const mark = "<</Type/Annot/Subtype/Highlight/Rect[72 697 130 709]/QuadPoints[72 709 118 709 72 697 118 697]/C[1 0.9 0.2]/Contents(Worth it)/F 4>>";
    const doc = await load(tiny(line(72, 700, "Notes are worth most"), mark));
    expect(await marksInFile(doc, [])).toEqual([{ page: 1, rects: [[72, 697, 118, 709]], text: "Notes are", color: "yellow", comment: "Worth it" }]);
  });
});
