// Where the links between the pages of one file go: a bookmark for each page and each heading.

import type { Block, Target } from "@kastenflow/web-viewer/render";

import type { ExportDoc } from "../types";

type Heading = Extract<Block, { type: "heading" }>;

/** The headings of a page, in reading order, wherever they stand. */
export function headingsOf(blocks: readonly Block[], out: Heading[] = []): Heading[] {
  for (const block of blocks) {
    if (block.type === "heading") out.push(block);
    else if (block.type === "columns") for (const column of block.columns) headingsOf(column, out);
    else if (block.type === "list") for (const item of block.items) headingsOf(item.children, out);
    else if (block.type === "quote" || block.type === "callout" || block.type === "toggle") headingsOf(block.children, out);
  }
  return out;
}

const plain = (text: string): string => text.trim().toLowerCase();
/** A heading as an address on the web writes it: `my-heading`. */
const slug = (text: string): string => plain(text).replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s+/g, "-");

export class Places {
  private readonly pages = new Map<string, number>();
  private readonly headings: Map<string, string>[];

  constructor(docs: readonly ExportDoc[]) {
    this.headings = docs.map((doc, page) => {
      if (!this.pages.has(doc.path)) this.pages.set(doc.path, page);
      const names = new Map<string, string>();
      const all = headingsOf(doc.page.blocks);
      // Its own words count before an address that happens to read the same.
      for (const read of [plain, slug]) for (const heading of all) if (!names.has(read(heading.text))) names.set(read(heading.text), headingName(page, heading.id));
      return names;
    });
  }

  /** The bookmark that `target` is, for a link on the page number `from`; null when this file does not hold it. */
  of(target: Target, from: number): string | null {
    if (target.to === "heading") return this.headings[from]?.get(plain(target.heading)) ?? null;
    if (target.to !== "note") return null;
    const page = this.pages.get(target.path);
    if (page === undefined) return null;
    return (target.heading && this.headings[page]!.get(plain(target.heading))) || pageName(page);
  }
}

// A name that begins with a line is kept out of Word's list of bookmarks. Forty characters is the most one can have.
export const pageName = (page: number): string => `_page${page + 1}`;
export const headingName = (page: number, id: string): string => `${pageName(page)}_${id.replace(/[^A-Za-z0-9_]/g, "")}`.slice(0, 40);
