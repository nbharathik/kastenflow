// What the side panel reads from the page: its headings for the outline and
// its words for the counts, taken from the editor's document. The document is
// the page itself, so what an embedded page shows in place is never mistaken
// for this page's own, and a heading folded away is still listed.

import type { Node } from "@milkdown/kit/prose/model";

/** A heading of the page, for the outline. */
export interface OutlineItem {
  level: number;
  text: string;
  /** Which heading of this text it is (from 1), counting every level: what `showHeading` takes. */
  nth: number;
}

/** Headings 1 to 3 with words in them, in order. */
export function outlineOf(doc: Node): OutlineItem[] {
  const seen = new Map<string, number>();
  const out: OutlineItem[] = [];
  doc.descendants((node) => {
    if (node.type.name === "heading") {
      const text = node.textContent.trim();
      const key = text.toLowerCase();
      const nth = (seen.get(key) ?? 0) + 1;
      seen.set(key, nth);
      const level = Number(node.attrs.level);
      if (text && level >= 1 && level <= 3) out.push({ level, text, nth });
    }
    return node.isBlock && !node.isTextblock;
  });
  return out;
}

/** The page's words as a reader sees them: blocks on lines of their own, no embedded page's text. */
export function wordsOfPage(doc: Node): string {
  return doc.textBetween(0, doc.content.size, "\n", (leaf) => (leaf.type.name.startsWith("block_name") ? "" : leaf.type.name === "wiki_link" && !leaf.attrs.embed ? String(leaf.attrs.value) : " "));
}
