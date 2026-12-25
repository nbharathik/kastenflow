import { expect, test } from "vitest";

import { readPage, type Block, type Resolver } from "@kastenflow/web-viewer/render";

import type { ExportChoices, ExportDoc, ExportSet } from "../types";
import { placeOf } from "./comments";
import { write } from "./index";
import { wordLanguage } from "./language";
import { Numbering } from "./numbering";
import { wordAddress } from "./runs";
import { tableWidths } from "./tables";
import { esc } from "./xml";

const choices: ExportChoices = { format: "word", theme: "light", paper: "a4", comments: true, facts: true };
const resolver: Resolver = {
  wiki: (title, heading) => (title === "Other" ? { to: "note", path: "other.md", title, ...(heading ? { heading } : {}) } : { to: "nowhere", title }),
  link: (href) => ({ to: "nowhere", title: href }),
  picture: () => ({ from: "nowhere" }),
};
const doc = (markdown: string, more: Partial<ExportDoc> = {}): ExportDoc => ({ path: "page.md", title: "Page", icon: null, lang: null, depth: 0, facts: [], page: readPage(markdown, resolver), comments: [], ...more });

/** The parts of the file by name. An entry says how it is kept: as it is, or pressed. */
async function partsOf(set: Partial<ExportSet> & { docs: ExportDoc[] }): Promise<Map<string, string>> {
  const { files } = await write({ title: "Page", lang: null, assets: new Map(), missed: [], ...set }, choices, {});
  const bytes = files[0]!.bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { inflateRawSync } = await import("node:zlib");
  const parts = new Map<string, string>();
  for (let at = 0; view.getUint32(at, true) === 0x04034b50; ) {
    const [method, size, name] = [view.getUint16(at + 8, true), view.getUint32(at + 18, true), view.getUint16(at + 26, true)];
    const data = bytes.slice(at + 30 + name, at + 30 + name + size);
    parts.set(new TextDecoder().decode(bytes.slice(at + 30, at + 30 + name)), new TextDecoder().decode(method === 8 ? inflateRawSync(data) : data));
    at += 30 + name + size;
  }
  return parts;
}

test("text is escaped, and loses what XML forbids", () => {
  expect(esc('a < b & "c" \u0000\u0008\ud800 😀\n')).toBe("a &lt; b &amp; &quot;c&quot;  😀\n");
});

test("only an address Word can read becomes a link", () => {
  expect(wordAddress("https://example.com/a b?c=d|e&f")).toBe("https://example.com/a%20b?c=d%7Ce&f");
  expect(wordAddress("http://[no")).toBeNull();
  expect(wordAddress("javascript:alert(1)")).toBeNull();
});

test("a language goes with its country, and an Asian one in its own place", () => {
  expect(wordLanguage("da")).toEqual({ "w:val": "da-DK" });
  expect(wordLanguage("zh-Hant")).toEqual({ "w:eastAsia": "zh-TW" });
  expect(wordLanguage(null)).toBeNull();
});

test("each numbered list counts for itself", async () => {
  const numbering = new Numbering();
  expect([numbering.numbered(1), numbering.numbered(5)]).toEqual([2, 3]);
  expect(numbering.xml()).toMatch(/w:abstractNumId="3".*?<w:start w:val="5"\/>/);

  const text = (await partsOf({ docs: [doc("1. a\n   - b\n2. c\n\nText\n\n1. d")] })).get("word/document.xml")!;
  expect([...text.matchAll(/<w:ilvl w:val="(\d)"\/><w:numId w:val="(\d)"\/>/g)].map((m) => `${m[1]}:${m[2]}`)).toEqual(["0:2", "1:1", "0:2", "0:3"]);
});

test("the columns of a table fill the paper, and none is too thin for its words", () => {
  const widths = tableWidths([["Name", "What it is about"], ["A", "word ".repeat(80)]], 2, 9000, 10.5);
  expect(widths.reduce((a, b) => a + b, 0)).toBe(9000);
  expect(widths[0]).toBeGreaterThan(600);
  expect(widths[1]).toBeGreaterThan(widths[0]! * 3);
});

test("comments stand on the words they quote, over marks, else on their section", async () => {
  expect(placeOf("one  two\nthree", "two three")).toEqual({ from: 5, to: 14 });
  const comment = (quote: string, section = "") => ({ author: "", created: null, text: "Why?", section, quote });
  const parts = await partsOf({ docs: [doc("Some **bold** words.\n\n## Part\n\nMore.", { comments: [comment("bold words"), comment("gone", "Part")] })] });
  const text = parts.get("word/document.xml")!.replace(/<w:t [^>]*>/g, "").replace(/<w:commentRange(Start|End) w:id="(\d)"\/>/g, "[$1$2]").replace(/<[^>]*>/g, "").trim();
  expect(text).toBe("PageSome [Start0]bold words[End0].[Start1]Part[End1]More.");
  expect(parts.get("word/comments.xml")!.match(/<w:comment /g)).toHaveLength(2);
  expect(parts.get("[Content_Types].xml")).toContain("/word/comments.xml");
});

test("several pages: contents that are filled in, headings a level down, links between them", async () => {
  const parts = await partsOf({ title: "Project", docs: [doc("See [[Other#Part]] and [[Gone]].", { title: "Home" }), doc("## Part\n\nWords[^1] again[^1].\n\n[^1]: A note.", { path: "other.md", title: "Other", depth: 1 })] });
  const text = parts.get("word/document.xml")!;
  expect(text).toContain(' TOC \\o &quot;1-3&quot; \\h \\z \\u ');
  expect(text).toContain('<w:hyperlink w:anchor="_page2_h1" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"/>');
  expect(text).toContain('w:name="_page2_h1"');
  expect(text.match(/<w:pageBreakBefore\/>/g)).toHaveLength(2);
  expect(text).toContain('<w:pStyle w:val="Heading2"/><w:pageBreakBefore/>');
  expect(text).toContain('<w:pStyle w:val="Heading4"/>');
  // One note, one mark; the second mark is a field that repeats its number.
  expect(text.match(/<w:footnoteReference /g)).toHaveLength(1);
  expect(text).toContain("NOTEREF _note1");
  expect(parts.get("word/footnotes.xml")).toContain("A note.");
});

test("every part is well formed, whatever a page holds", async () => {
  const table: Block = { type: "table", align: [null, "right"], head: [[], []], rows: [[[{ type: "code", text: "<x>\t&" }]]] };
  const nested: Block[] = [{ type: "callout", callout: { label: "Tip", icon: "💡", tone: "gray" }, title: [], fold: "closed", children: [table] }, { type: "columns", widths: [], columns: [[], [table]] }, { type: "quote", children: [] }, { type: "quote", children: [table] }];
  const page = doc("- [x] done\n- [ ]\n\n$$\nx^2\n$$\n\n---\n\n![[Other]]", { icon: "🧭", facts: [{ name: "A & b", text: "<c>" }] });
  page.page.blocks.push(...nested);
  const parts = await partsOf({ lang: "da", docs: [page] });
  for (const [name, xml] of parts) expect(new DOMParser().parseFromString(xml, "application/xml").querySelector("parsererror"), name).toBeNull();
  const document = new DOMParser().parseFromString(parts.get("word/document.xml")!, "application/xml");
  // Word calls a file damaged for a cell that does not end with a paragraph, and for two controls or bookmarks of one number.
  for (const cell of Array.from(document.getElementsByTagName("w:tc"))) expect(cell.lastElementChild?.tagName).toBe("w:p");
  const links = [...parts.get("word/_rels/document.xml.rels")!.matchAll(/ Target="([^"]+)"/g)].map((m) => `word/${m[1]}`);
  for (const link of links) expect([...parts.keys()]).toContain(link);
});
