// For `[[Page#^words`: the blocks of that page by their words. A block without
// a name gets one when it is picked: in the page being written by the same step
// that puts the link in, in any other page by the vault.

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorState } from "@milkdown/kit/prose/state";

import { canName, nameOf, wordsOfBlock } from "../blocks/block-names";
import { isTitle } from "../blocks/titles";
import { findLink, foundPage, retarget, type LinkProvider, type PageLink } from "../links";
import type { MenuItem, MenuSection } from "../ui/popover";

/** What a pick puts in: a link's text, or what will be one once the block has its name. */
export type BlockPick =
  | { value: string }
  /** The block at `pos` of this page; `link` is its link's text once it has a name. */
  | { pos: number; link: (name: string) => string }
  | { later: Promise<string> };

const MOST = 12;

interface OwnBlock {
  pos: number;
  name: string | null;
  words: string;
}

/** The blocks of the page being written that a link can go to, but not the one the caret is in. */
export function ownBlocks(state: EditorState): OwnBlock[] {
  const out: OwnBlock[] = [];
  const { doc, selection } = state;
  const visit = (parent: Node, start: number, around = "") =>
    parent.forEach((node, offset, index) => {
      const pos = start + offset;
      const type = node.type.name;
      const line = parent.type.name === "list_item" && index === 0;
      const written = type === "list_item" ? node.firstChild : node;
      const at = type === "list_item" ? pos + 1 : pos;
      const here = written?.isTextblock && selection.head > at && selection.head < at + written.nodeSize;
      if (!line && !here && !isTitle(node) && !/_list$/.test(type) && canName(doc, pos)) {
        const words = wordsOfBlock(node);
        // A callout without a title reads as its first line: the line is not listed a second time.
        if (words && words !== around) out.push({ pos, name: nameOf(doc, pos), words });
      }
      if (/_list$|^(?:list_item|toggle|callout|columns|column)$/.test(type)) visit(node, pos + 1, /^(?:toggle|callout)$/.test(type) ? wordsOfBlock(node) : "");
    });
  visit(doc, 0);
  return out;
}

function items<T extends { name: string | null; words: string }>(blocks: readonly T[], part: string, pick: (block: T) => void): MenuItem[] {
  return blocks
    .filter((block) => block.words.toLowerCase().includes(part) || (part !== "" && block.name?.toLowerCase().startsWith(part)))
    .slice(0, MOST)
    .map((block, i) => ({ key: `block:${i}`, label: block.words, icon: "icon:text", onPick: () => pick(block) }));
}

/** The menu for a query with `#^` in it; null for any other. `again` redraws once the page is read. */
export function blockSections(query: string, state: EditorState, links: LinkProvider, pick: (pick: BlockPick) => void, again: () => void): MenuSection[] | null {
  const mark = query.indexOf("#^");
  if (mark < 0 || !links.blocks) return null;
  const title = query.slice(0, mark).trim();
  const part = query.slice(mark + 2).trim().toLowerCase();
  const page: PageLink | undefined = title ? foundPage(findLink(links, title)) : undefined;
  if (title && !page) return [{ title: "Blocks", items: [] }];
  const target = page ? (links.linkText?.(page) ?? page.title) : "";
  const link = (name: string) => retarget(`#^${name}`, target);
  const list = page ? links.blocks(page, again) : "own";
  if (list === "own") {
    return [{ title: "Blocks on this page", items: items(ownBlocks(state), part, ({ pos, name }) => pick(name ? { value: link(name) } : { pos, link })) }];
  }
  const { base, blocks } = list ?? { base: "", blocks: [] };
  const name = async (line: number) => {
    const given = await links.nameBlock?.(page!, base, line);
    return given ? link(given) : target;
  };
  return [{ title: `Blocks in ${page!.title}`, items: items(blocks, part, (block) => pick(block.name ? { value: link(block.name) } : { later: name(block.line) })) }];
}
