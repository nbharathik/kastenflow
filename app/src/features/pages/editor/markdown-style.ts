// How the editor spells the blocks it writes. Untouched blocks keep their own
// bytes; new and edited ones follow Notion's Markdown export: `- [ ] text`
// to-dos, `-` bullets and `---` dividers, instead of remark's `*` defaults.
// How an item with nothing in it is written is in blocks/list-item.ts.

import { remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { remarkGFMPlugin } from "@milkdown/kit/preset/gfm";

import { writeBreak } from "./blocks/cell-breaks";
import { writeLink } from "./blocks/link";
import { keepApartInItem, keepEmptyItemApart, writeItem } from "./blocks/list-item";

/** A table's columns are filled up with spaces to stand under each other, up to this many characters. Past it nobody sees them line up
 * any more, and one long text in a cell would add its length to every row of the table. */
const COLUMN_CHARS = 80;

/** Call from `editor.config`. */
export function configureMarkdownStyle(ctx: Ctx): void {
  ctx.update(remarkStringifyOptionsCtx, (prev) => ({
    ...prev,
    bullet: "-" as const,
    bulletOther: "*" as const,
    rule: "-" as const,
    handlers: { ...prev.handlers, listItem: writeItem as never, link: writeLink as never, break: writeBreak as never },
    join: [...(prev.join ?? []), keepApartInItem as never, keepEmptyItemApart as never],
  }));
  ctx.update(remarkGFMPlugin.options.key, (prev) => ({ ...prev, stringLength: (cell: string) => Math.min(cell.length, COLUMN_CHARS) }));
}
