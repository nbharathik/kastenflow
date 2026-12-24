// How the editor spells the blocks it writes. Untouched blocks keep their own
// bytes; new and edited ones follow Notion's Markdown export: `- [ ] text`
// to-dos, `-` bullets and `---` dividers, instead of remark's `*` defaults.
// How an item with nothing in it is written is in blocks/list-item.ts.

import { remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";

import { writeBreak } from "./blocks/cell-breaks";
import { writeLink } from "./blocks/link";
import { keepEmptyItemApart, writeItem } from "./blocks/list-item";

/** Call from `editor.config`. */
export function configureMarkdownStyle(ctx: Ctx): void {
  ctx.update(remarkStringifyOptionsCtx, (prev) => ({
    ...prev,
    bullet: "-" as const,
    bulletOther: "*" as const,
    rule: "-" as const,
    handlers: { ...prev.handlers, listItem: writeItem as never, link: writeLink as never, break: writeBreak as never },
    join: [...(prev.join ?? []), keepEmptyItemApart as never],
  }));
}
