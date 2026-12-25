// A long page's list of contents, and the words that stand for a page in a link's preview.

import { plainText, type Block, type Page } from "@kastenflow/web-viewer/render";

export interface Entry {
  id: string;
  text: string;
  /** 0 for the highest level the page uses. */
  depth: number;
}

/** A page with fewer headings has no list of contents. */
const LEAST = 4;
const DEEPEST = 2;
const DESCRIPTION = 180;

const open = (list: readonly Block[]): Block[] => list.flatMap((b) => (b.type === "columns" ? b.columns.flatMap(open) : [b]));

/** The headings that stand open on the page, at most three levels; none for a short page. */
export function outlineOf(page: Page): Entry[] {
  const heads = open(page.blocks).flatMap((b) => (b.type === "heading" && b.text ? [b] : []));
  const top = Math.min(...heads.map((h) => h.level));
  const shown = heads.filter((h) => h.level - top <= DEEPEST);
  return shown.length < LEAST ? [] : shown.map((h) => ({ id: h.id, text: h.text, depth: h.level - top }));
}

/** The page without a first heading that only repeats its title, and with its other headings under that title. */
export function underTitle(page: Page, title: string): Page {
  const [first, ...rest] = page.blocks;
  const repeats = first?.type === "heading" && first.level === 1 && first.text.toLowerCase() === title.trim().toLowerCase();
  const blocks = repeats ? rest : page.blocks;
  const lower = (list: readonly Block[]): Block[] =>
    list.map((b) => {
      if (b.type === "heading") return { ...b, level: Math.min(6, b.level + 1) as 1 | 2 | 3 | 4 | 5 | 6 };
      if (b.type === "columns") return { ...b, columns: b.columns.map(lower) };
      if (b.type === "quote" || b.type === "callout" || b.type === "toggle") return { ...b, children: lower(b.children) };
      if (b.type === "list") return { ...b, items: b.items.map((item) => ({ ...item, children: lower(item.children) })) };
      return b;
    });
  // One heading of the first level is the page's title, so the page's own go one down.
  const hasTop = open(blocks).some((b) => b.type === "heading" && b.level === 1);
  return { ...page, blocks: hasTop ? lower(blocks) : blocks };
}

/** The section under a heading, up to the next one of its level; null when there is none. */
export function sectionOf(page: Page, heading: string): Page | null {
  const at = page.blocks.findIndex((b) => b.type === "heading" && b.text.toLowerCase() === heading.trim().toLowerCase());
  const head = page.blocks[at];
  if (head?.type !== "heading") return null;
  const end = page.blocks.findIndex((b, i) => i > at && b.type === "heading" && b.level <= head.level);
  const blocks = page.blocks.slice(at, end < 0 ? undefined : end);
  const named = new Set<number>();
  const look = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(look);
    if (value === null || typeof value !== "object") return;
    const node = value as { type?: string; n?: number };
    if (node.type === "footnote" && node.n !== undefined) named.add(node.n);
    Object.values(value).forEach(look);
  };
  look(blocks);
  return { ...page, blocks, footnotes: page.footnotes.filter((note) => named.has(note.n)) };
}

/** The page's first words. */
export function firstWords(page: Page): string {
  let words = "";
  const read = (list: readonly Block[]): void => {
    for (const b of list) {
      if (words.length > DESCRIPTION) return;
      if (b.type === "paragraph") words += ` ${plainText(b.children.filter((c) => c.type !== "math"))}`;
      else if (b.type === "quote" || b.type === "callout" || b.type === "toggle") read(b.children);
      else if (b.type === "columns") b.columns.forEach(read);
      else if (b.type === "list") b.items.forEach((item) => read(item.children));
    }
  };
  read(page.blocks);
  return shortened(words.replace(/\s+/g, " ").trim(), DESCRIPTION);
}

/** `text` cut at a word, with "…", when it is longer than `most`. */
export function shortened(text: string, most: number): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  const space = cut.lastIndexOf(" ");
  return `${(space > most / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}
