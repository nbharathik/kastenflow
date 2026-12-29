// The title of a page made from blocks: their first heading, else their first words.

import type { Node } from "@milkdown/kit/prose/model";

import { parseWikiTarget } from "../links";

/** The most letters a title takes from the text. */
const LONGEST = 60;

/** A line's words: a link to a page says its title, a picture nothing. Marks that mean something in a link go. */
function plain(node: Node): string {
  const leaf = (n: Node) => {
    if (n.type.name !== "wiki_link") return " ";
    const { alias, title, heading } = parseWikiTarget(String(n.attrs.value));
    return alias || title || heading;
  };
  return node.textBetween(0, node.content.size, " ", leaf).replace(/[[\]|#^\p{Cc}]+/gu, " ").replace(/\s+/g, " ").trim();
}

/** `text`, ending with a whole word when it is too long. */
function short(text: string): string {
  if (text.length <= LONGEST) return text;
  // A letter made of two parts (an emoji) is not cut in half.
  const cut = text.slice(0, LONGEST + 1).replace(/[\uD800-\uDBFF]$/, "");
  const space = cut.lastIndexOf(" ");
  return (space > LONGEST / 3 ? cut.slice(0, space) : [...cut].slice(0, -1).join("")).replace(/[\s,;:.–—-]+$/, "");
}

export function titleOfBlocks(blocks: readonly Node[]): string {
  let heading = "";
  let words = "";
  const look = (node: Node) => {
    if (heading) return false;
    if (!node.isTextblock) return true;
    const text = plain(node);
    if (node.type.name === "heading") heading = text;
    words ||= text;
    return false;
  };
  for (const block of blocks) if (look(block)) block.descendants(look);
  return short(heading || words) || "New page";
}
