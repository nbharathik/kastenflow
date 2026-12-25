// What a drag or a copy out of the page says of itself: which page it is from, and its blocks as Markdown. A slide beside the page makes
// of it what the blocks are (a table, a formula) and remembers the page. Every other program gets the HTML and the text, as before.

import type { Ctx } from "@milkdown/kit/ctx";
import type { Slice } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { PAGE_BLOCKS_TYPE, pathOfPage, type PageBlocks } from "../../../workspace/page-blocks";
import { findDiagram, linksOf } from "../links";
import { foldKeyCtx } from "../sections/key";

const contexts = new WeakMap<EditorView, Ctx>();

/** A diagram is named on the page by its title or the end of its path; elsewhere only its whole path finds it. */
function withPaths(ctx: Ctx, markdown: string): string {
  const diagrams = linksOf(ctx).diagrams?.() ?? [];
  if (diagrams.length === 0) return markdown;
  return markdown.replace(/^!\[\[([^\]|]+\.drawio(?:\.svg)?)\]\]$/gim, (whole, target: string) => {
    const found = findDiagram(diagrams, target);
    return found ? `![[${found.path}]]` : whole;
  });
}

function carried(view: EditorView, markdown: string): PageBlocks | null {
  const ctx = contexts.get(view);
  const key = ctx?.get(foldKeyCtx.key);
  return ctx && key && markdown.trim() ? { page: pathOfPage(key), markdown: withPaths(ctx, markdown) } : null;
}

/** Part of the page as it leaves it; null for a page that is nowhere yet. */
export function blocksOf(view: EditorView, slice: Slice): PageBlocks | null {
  try {
    return carried(view, view.serializeForClipboard(slice).text);
  } catch {
    // What cannot be written as Markdown still moves within the page.
    return null;
  }
}

export const carryBlocks = $prose(
  (ctx) =>
    new Plugin({
      key: new PluginKey("KASTEN_CARRY"),
      view(view) {
        contexts.set(view, ctx);
        // After the editor's own listeners, which empty the data and put the HTML and the text on it.
        const add = (event: Event) => {
          const data = event instanceof MouseEvent ? (event as DragEvent).dataTransfer : (event as ClipboardEvent).clipboardData;
          // An embed or a block of code that has a drag or a copy of its own keeps it.
          if (!data || (event.type !== "dragstart" && !event.defaultPrevented) || (event.type === "dragstart" && !view.dragging)) return;
          const blocks = carried(view, data.getData("text/plain"));
          if (blocks) data.setData(PAGE_BLOCKS_TYPE, JSON.stringify(blocks));
        };
        const kinds = ["dragstart", "copy", "cut"] as const;
        for (const kind of kinds) view.dom.addEventListener(kind, add);
        return {
          destroy() {
            for (const kind of kinds) view.dom.removeEventListener(kind, add);
          },
        };
      },
    }),
);
