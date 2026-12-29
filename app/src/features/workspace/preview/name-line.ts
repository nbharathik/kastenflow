// The browser preview's way to name a block, which the core does inside the app
// (kasten-core pages/names.rs).

import { blocksOf, withoutName, type MarkdownBlock } from "../../pages/markdown/block-names";
import { newName } from "../../pages/editor/blocks/block-names";

const LONE_LINK = /^\s*(?:!?\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]*\))\s*$/;

/** The body with a name on the innermost block that `line` is in, and the name. */
export function nameLine(body: string, line: number): { body: string; name: string } {
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  const lines = body.split(/\r?\n/);
  const holding = blocksOf(body).filter((block) => block.kind !== "list" && block.from <= line && line <= block.to);
  const block = holding.reduce<MarkdownBlock | null>((best, one) => (best && best.to - best.from < one.to - one.from ? best : one), null);
  if (!block) throw new Error("There is no block to name on that line");
  if (block.name) return { body, name: block.name };
  const name = newName(new Set(blocksOf(body).flatMap((one) => (one.name ? [one.name.toLowerCase()] : []))));
  const inline = block.kind === "heading" || block.kind === "item" || (block.kind === "paragraph" && !LONE_LINK.test(lines[block.from]!));
  if (inline) {
    // The words end where the first thing inside the item begins.
    const inner = blocksOf(body).find((one) => one.from > block.from && one.from <= block.to);
    let last = block.kind === "heading" ? block.from : Math.min(block.to, inner ? inner.from - 1 : block.to);
    while (last > block.from && lines[last]!.trim() === "") last--;
    lines[last] = `${withoutName(lines[last]!).trimEnd()} ^${name}`;
  } else lines.splice(block.to + 1, 0, "", `^${name}`, ...(lines[block.to + 1]?.trim() ? [""] : []));
  return { body: lines.join(eol), name };
}
