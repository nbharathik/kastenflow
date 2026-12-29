// The table of what each export keeps, held against the app: every kind a page can have is in it, and what it promises is in the files.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

import { loadSlides } from "@kasten-slides/wasm";
import type { Block, Inline } from "@kastenflow/web-viewer/render";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { readPage } from "@kastenflow/web-viewer/render";

import { SLASH_CHOICES } from "../../pages/editor/menus/catalog";
import { SLASH_PLUGINS } from "../../pages/editor/agent-parity";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { collectPages } from "../collect";
import { documentParts } from "../html/document";
import { write as writeHtml } from "../html";
import { write as writeMarkdown } from "../markdown";
import type { ExportChoices, ExportSet, Written } from "../types";
import { write as writeWord } from "../word";
import { withTables } from "./doc";
import { EVERYTHING, EverythingVault } from "./everything";
import { NO_KIND, PAGE_KINDS, type PageRow } from "./page";

const rows = Object.entries(PAGE_KINDS) as [string, PageRow][];
const probes = rows.filter(([, row]) => row.probe !== "").map(([name, row]) => [name, row.probe] as const);
const CHOICES: ExportChoices = { format: "html", theme: "light", paper: "a4", comments: true, facts: true };

let vault: EverythingVault;
let set: ExportSet;

beforeAll(async () => {
  // Photographs are cleaned by the engine, which this window cannot fetch.
  await loadSlides(readFileSync(join(import.meta.dirname, "../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  // jsdom reads no pictures and says nothing either: here it says so at once.
  vi.stubGlobal("Image", class { onerror?: () => void; set src(_: string) { queueMicrotask(() => this.onerror?.()); } });
  vault = new EverythingVault();
  set = await collectPages(vault, await vault.list(), [{ path: EVERYTHING, depth: 0 }], "One of everything", { theme: "light", comments: true, facts: true });
}, 30_000);
afterAll(() => void vi.unstubAllGlobals());

function typesIn(blocks: readonly Block[], found: { blocks: Set<string>; inline: Set<string> }): typeof found {
  const words = (nodes: readonly Inline[]): void => {
    for (const node of nodes) {
      found.inline.add(node.type);
      if ("children" in node) words(node.children);
    }
  };
  for (const block of blocks) {
    found.blocks.add(block.type);
    if (block.type === "paragraph" || block.type === "heading") words(block.children);
    else if (block.type === "table") [block.head, ...block.rows].forEach((row) => row.forEach(words));
    else if (block.type === "list") block.items.forEach((item) => typesIn(item.children, found));
    else if (block.type === "columns") block.columns.forEach((column) => typesIn(column, found));
    else if ("children" in block) typesIn(block.children, found);
  }
  return found;
}

/** The text of every file of an export: a Word file's parts lie in it as they are (stored) or are unpacked. */
async function textOf(written: Written): Promise<string> {
  const parts: string[] = [];
  for (const file of written.files) parts.push(/\.docx$/.test(file.name) ? unzipped(file.bytes) : /^(text|application\/(json|xml))/.test(file.type) ? new TextDecoder().decode(file.bytes) : "");
  return parts.join("\n");
}

function unzipped(bytes: Uint8Array): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let out = "";
  for (let at = 0; at + 30 < bytes.length && view.getUint32(at, true) === 0x04034b50; ) {
    const [method, size, name, extra] = [view.getUint16(at + 8, true), view.getUint32(at + 18, true), view.getUint16(at + 26, true), view.getUint16(at + 28, true)];
    const from = at + 30 + name + extra;
    const data = bytes.slice(from, from + size);
    const plain = method === 0 ? data : inflateRawSync(data);
    if (/\.(xml|rels)$/.test(new TextDecoder().decode(bytes.slice(at + 30, at + 30 + name)))) out += new TextDecoder().decode(plain).replace(/<\/w:p>/g, "\n").replace(/<[^>]*>/g, "");
    at = from + size;
  }
  return out;
}

describe("the table of what each export keeps", () => {
  it("has a row for every entry of the slash menu", () => {
    const known = new Set([...rows.flatMap(([, row]) => row.slash), ...Object.keys(NO_KIND)]);
    const offered = [...SLASH_CHOICES.map((c) => (/^(color|background)-/.test(c.key) ? "colour" : c.key)), ...Object.keys(SLASH_PLUGINS)];
    expect([...new Set(offered)].filter((key) => !known.has(key)), "say in kept/page.ts how these come out of every export").toEqual([]);
  });

  it("is the one in the guide", () => {
    const path = join(import.meta.dirname, "../../../../../docs/exports.md");
    const text = readFileSync(path, "utf8");
    if (process.env["EXPORT_DOCS"] === "write") writeFileSync(path, withTables(text));
    else expect(text, "write the guide again: EXPORT_DOCS=write npx vitest run src/features/export/kept").toBe(withTables(text));
  });
});

describe("a page with one of everything", () => {
  it("holds every kind the table names", async () => {
    const page = readPage(splitFrontmatter((await vault.read(EVERYTHING)).text).body, { wiki: (title) => ({ to: "note", path: title, title }), link: (title) => ({ to: "nowhere", title }), picture: (path) => ({ from: "vault", path }), cite: () => ({ who: "A", year: "1", title: "T" }) });
    const found = typesIn(page.blocks, { blocks: new Set(), inline: new Set() });
    const missing = [...rows.flatMap(([, r]) => (r.blocks ?? []).filter((b) => !found.blocks.has(b))), ...rows.flatMap(([, r]) => (r.inline ?? []).filter((i) => !found.inline.has(i)))];
    expect(missing).toEqual([]);
    const text = (await vault.read(EVERYTHING)).text;
    expect(rows.filter(([, r]) => r.slash.length > 0 && r.probe && !r.thing && !text.includes(r.probe) && r.probe !== "Embeddedwords" && r.probe !== "Citedauthor").map(([name]) => name)).toEqual([]);
  });

  it("is read without anything missing, and holds only blocks a writer knows", () => {
    expect(set.missed).toEqual([]);
    const found = typesIn(set.docs[0]!.page.blocks, { blocks: new Set(), inline: new Set() });
    expect([...found.blocks].filter((type) => type === "embed" || type === "raw")).toEqual([]);
    expect(set.docs[0]!.lang).toBe("en-GB");
  });

  it.each([
    ["Word", (s: ExportSet) => writeWord(s, { ...CHOICES, format: "word" }, {}).then(textOf)],
    ["a web page", (s: ExportSet) => writeHtml(s, CHOICES, {}).then(textOf)],
    ["Markdown", (s: ExportSet) => writeMarkdown(s, { ...CHOICES, format: "markdown" }, {}).then(textOf)],
    ["paper, which the PDF and the printer are given", async (s: ExportSet) => (await documentParts(s, { ...CHOICES, format: "pdf" }, { for: "paper" })).body],
  ])("comes out as %s with every kind in it", async (_, make) => {
    const text = await make(set);
    expect(probes.filter(([, probe]) => !text.includes(probe)).map(([name]) => name)).toEqual([]);
    expect(text).not.toMatch(/\[object Object\]|undefined|A comment nobody should read|kasten:|asset:\/\//);
  }, 30_000);
});
