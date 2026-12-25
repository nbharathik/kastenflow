// The highlight colours and a comment, as items of the editor's selection
// toolbar, so selected words on a page kept from the web get one bar, not two.
// The items are in every editor's toolbar but show only on a page kept from the
// web (annotations.css); a click goes to the page that holds the toolbar.

import "../sources/colors.css";
import "../sources/reader/reader-marks.css";
import "./annotations.css";

import type { ToolbarFeatureConfig } from "@milkdown/crepe/feature/toolbar";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorView } from "@milkdown/kit/prose/view";

import { HIGHLIGHT_COLORS, COLOR_NAMES } from "../sources/colors";
import { keepColor, lastColor } from "../sources/last-color";
import type { Box } from "../../ui/stay-inside";
import type { Words } from "./anchor";
import { openCommentPop } from "./comment-pop";
import { keyNow } from "./highlight-keys";
import { highlighterAt, type Highlighter } from "./highlight-registry";
import { letGo } from "./mark-events";

type Group = ReturnType<Parameters<NonNullable<ToolbarFeatureConfig["buildToolbar"]>>[0]["addGroup"]>;

const COMMENT_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" style="fill:none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8 9.5h8M8 12.5h5"/></svg>';

const swatch = (color: string) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" style="fill:var(--swatch-${color});stroke:none"/></svg>`;

/** Where the selected words are: from the top of their first line to the foot of their last. */
function wordsBox(view: EditorView): Box | null {
  if (view.isDestroyed || !view.dom.isConnected) return null;
  const { from, to } = view.state.selection;
  try {
    const [a, b] = [view.coordsAtPos(from), view.coordsAtPos(to, -1)];
    const left = Math.min(a.left, b.left);
    return { left, top: a.top, width: Math.max(a.left, b.right) - left, height: b.bottom - a.top };
  } catch {
    return view.dom.getBoundingClientRect();
  }
}

function run(ctx: Ctx, pick: (page: Highlighter, words: Words) => void): void {
  const view = ctx.get(editorViewCtx);
  const page = highlighterAt(view.dom);
  const words = page?.words();
  if (page && words) pick(page, words);
}

/** Adds the five colours and Comment to a toolbar group. */
export function addHighlightItems(group: Group): Group {
  HIGHLIGHT_COLORS.forEach((color, i) => {
    const key = `kasten-hl-${color}`;
    group.addItem(key, {
      icon: swatch(color),
      label: `Highlight ${COLOR_NAMES[color].toLowerCase()}`,
      active: () => false,
      onRun: (ctx: Ctx) =>
        run(ctx, (page, words) => {
          keepColor(color);
          void page.add(words, color);
          letGo(ctx.get(editorViewCtx));
        }),
    });
    // Read each time the bar is drawn, so that its tooltip shows the key that works now.
    const item = group.group?.items.find((one) => one.key === key);
    if (item) Object.defineProperty(item, "shortcut", { enumerable: true, get: () => keyNow(String(i + 1)) });
  });
  return group.addItem("kasten-hl-comment", {
    icon: COMMENT_ICON,
    label: "Highlight with a comment",
    active: () => false,
    onRun: (ctx: Ctx) =>
      run(ctx, (page, words) => {
        const view = ctx.get(editorViewCtx);
        openCommentPop({
          // Words that could not be saved wait for the next comment on the same page.
          key: `page:${page.path}`,
          anchor: () => wordsBox(view),
          bounds: page.dom.querySelector<HTMLElement>(".kasten-page-main"),
          back: () => !view.isDestroyed && view.focus(),
          onSave: (comment) => {
            const added = page.add(words, lastColor(), comment);
            letGo(view);
            return added;
          },
        });
      }),
  });
}
