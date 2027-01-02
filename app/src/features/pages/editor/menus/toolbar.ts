// The buttons of the bar over picked words, in Notion's order: "Ask AI" first,
// then bold, italic, underline and strikethrough, code and link, then colour
// ("A"), Turn into and what else can be done with the words. How the bar comes
// and goes is in toolbar-view.ts.

import { commandsCtx, editorViewCtx, schemaCtx, type CmdKey } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { toggleEmphasisCommand, toggleStrongCommand } from "@milkdown/kit/preset/commonmark";
import { toggleStrikethroughCommand } from "@milkdown/kit/preset/gfm";

import { selectionTools } from "../../../../plugins/contributions";
import { readAloud } from "../../../aloud/registry";
import { addHighlightItems, COMMENT_ICON } from "../../../annotations/toolbar-items";
import { commentAt } from "../../comments/comment-registry";
import { askAboutSelection } from "../ai/ask-here";
import { applyColor, type LastColor, type NotionColor } from "../blocks/color";
import { openAskMenu } from "../ai/ask-menu";
import { closesWith } from "../ui/close-with-editor";
import { Popover } from "../ui/popover";
import { colorSections, openBlockMenu } from "./block-menu";
import { currentBlock } from "./block-nav";
import { blocksOfSelection } from "./block-range";
import { inlineCode } from "./keymap";
import { linkPicked } from "./link-keys";
import { selectionMarkdown } from "./selection-markdown";
import { ToolbarBuilder, type ToolbarGroup, type ToolbarItem } from "./toolbar-groups";

const COLOR_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 16 12 5l4.5 11M9.2 12h5.6"/><path d="M5.5 20h13" stroke-width="2.4"/></svg>';

const TURN_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h10M5 12h7M5 17h10"/><path d="m16.5 11 2 2 2-2"/></svg>';

const AI_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4M22 4h-4"/></svg>';

// A line icon (a lightbulb), drawn with its own fill so the toolbar's filled-icon style leaves it open.
const EXPLAIN_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" style="fill:none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/></svg>';

const CHAT_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" style="fill:none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/></svg>';

/** A line icon in the bar's size, from the paths in it. One that everybody knows has a name, so that no label pops up over it (ui/tip.ts). */
const drawn = (paths: string, name = "") =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${name && ` data-icon="${name}"`}>${paths}</svg>`;

const ALOUD_ICON = drawn('<path d="M11 5 6.5 8.5H3v7h3.5L11 19z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6a9 9 0 0 1 0 12"/>');
const BOLD_ICON = drawn('<path stroke-width="2.4" d="M7.5 12H13a3.5 3.5 0 0 1 0 7H7.5V5H12a3.5 3.5 0 0 1 0 7"/>', "bold");
const UNDERLINE_ICON = drawn('<path d="M7.5 5v6.5a4.5 4.5 0 0 0 9 0V5"/><path d="M6 20h12"/>', "underline");
const ITALIC_ICON = drawn('<path d="M18 5h-7M13 19H6M14.5 5l-5 14"/>', "italic");
const STRIKE_ICON = drawn('<path d="M16 7.5C15.5 6 14 5 12 5c-2.2 0-4 1.2-4 3.2 0 1.6 1.2 2.6 3 3.3M8 16.5C8.5 18 10 19 12 19c2.3 0 4.2-1.2 4.2-3.3 0-.7-.2-1.2-.5-1.7M5 12h14"/>', "strikethrough");
const CODE_ICON = drawn('<path d="m16.5 16 4-4-4-4M7.5 8l-4 4 4 4M13.5 5.5l-3 13"/>');
const LINK_ICON = drawn('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>');

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const shortcut = (keys: string) => (mac ? keys.replace("Ctrl+", "⌘").replace("Alt+", "⌥").replace("Shift+", "⇧") : keys);

let menu: Popover | null = null;

function hasColor(ctx: Ctx): boolean {
  const { state } = ctx.get(editorViewCtx);
  const { marks } = ctx.get(schemaCtx);
  const { from, to } = state.selection;
  return [marks.text_color, marks.bg_color, marks.highlight].some((type) => type !== undefined && state.doc.rangeHasMark(from, to, type));
}

function openColorMenu(ctx: Ctx): void {
  const view = ctx.get(editorViewCtx);
  const button = view.dom.parentElement?.querySelector<HTMLElement>('[data-toolbar-item="kasten-color"]');
  menu?.close();
  const apply = (mark: LastColor["mark"], color: NotionColor | null) => {
    const type = ctx.get(schemaCtx).marks[mark];
    if (type) view.dispatch(applyColor(view.state, type, color));
  };
  const marked = markActive(ctx, "highlight");
  const highlight = { key: "highlight", label: "Highlight", hint: "==words==", icon: "A", iconClass: "kasten-swatch kasten-bg_color-yellow", active: marked, onPick: () => apply("highlight", marked ? null : "yellow") };
  menu = closesWith(
    view,
    new Popover(
      [{ items: [highlight] }, ...colorSections(apply)],
      { anchor: () => (button ?? view.dom).getBoundingClientRect(), ownKeys: true, label: "Colour" },
    ),
  );
}

function markActive(ctx: Ctx, name: string): boolean {
  const { state } = ctx.get(editorViewCtx);
  const type = ctx.get(schemaCtx).marks[name];
  const { from, to, empty } = state.selection;
  return !!type && !empty && state.doc.rangeHasMark(from, to, type);
}

/** Turn into for the selection: every block it runs over, not just the first. */
function openTurnInto(ctx: Ctx): void {
  const view = ctx.get(editorViewCtx);
  const block = currentBlock(view.state);
  const spanned = blocksOfSelection(view.state);
  const button = view.dom.parentElement?.querySelector<HTMLElement>('[data-toolbar-item="kasten-turn"]');
  if (!block) return;
  menu?.close();
  menu = openBlockMenu(view, spanned?.from ?? block.pos, () => (button ?? view.dom).getBoundingClientRect(), spanned && spanned.count > 1 ? spanned : undefined);
}

/** An item that turns a mark on and off. */
function markItem(mark: string, command: CmdKey<unknown>, icon: string, label: string, keys: string): Omit<ToolbarItem, "key"> {
  return { icon, label, shortcut: shortcut(keys), toggles: true, active: (ctx) => markActive(ctx, mark), onRun: (ctx) => void ctx.get(commandsCtx).call(command) };
}

/** Turns the picked words into code, or back. */
function runCode(ctx: Ctx): void {
  const view = ctx.get(editorViewCtx);
  inlineCode(view.state, view.dispatch);
}

/** Adds everything to a builder that has the groups "formatting" and "function". */
export function buildToolbar(builder: ToolbarBuilder): void {
  const formatting = builder.getGroup("formatting").group.items;
  const italic = formatting.findIndex((item) => item.key === "italic");
  formatting.splice(italic + 1, 0, {
    key: "underline",
    icon: UNDERLINE_ICON,
    label: "Underline",
    shortcut: shortcut("Ctrl+U"),
    toggles: true,
    active: (ctx) => markActive(ctx, "underline"),
    onRun: (ctx) => {
      const view = ctx.get(editorViewCtx);
      const type = ctx.get(schemaCtx).marks.underline;
      if (!type) return;
      const { from, to } = view.state.selection;
      const tr = view.state.doc.rangeHasMark(from, to, type) ? view.state.tr.removeMark(from, to, type) : view.state.tr.addMark(from, to, type.create());
      view.dispatch(tr);
    },
  });

  builder
    .addGroup("kasten-ai", "AI")
    .addItem("kasten-ai", { icon: AI_ICON, label: "Ask AI", active: () => false, onRun: (ctx) => openAskMenu(ctx.get(editorViewCtx)) })
    .addItem("kasten-explain", { icon: EXPLAIN_ICON, label: "Explain", active: () => false, onRun: (ctx: Ctx) => void askAboutSelection(ctx.get(editorViewCtx), { kind: "explain" }) });
  // "Ask AI" leads, as in Notion; build() hands back the builder's own list.
  const groups = builder.build();
  groups.unshift(groups.pop()!);

  const kastenGroup = builder
    .addGroup("kasten", "Colour")
    .addItem("kasten-color", { icon: COLOR_ICON, label: "Colour", shortcut: shortcut("Ctrl+Shift+H"), menu: true, active: hasColor, onRun: openColorMenu })
    .addItem("kasten-turn", { icon: TURN_ICON, label: "Turn into", shortcut: shortcut("Ctrl+/"), menu: true, active: () => false, onRun: openTurnInto })
    .addItem("kasten-comment", { icon: COMMENT_ICON, label: "Comment", shortcut: shortcut("Ctrl+Alt+M"), active: () => false, onRun: (ctx: Ctx) => commentAt(ctx.get(editorViewCtx).dom) })
    // Keeps the selection with the chat (loaded on demand: the chat is not part of the editor).
    .addItem("kasten-to-chat", { icon: CHAT_ICON, label: "Add to chat", shortcut: shortcut("Ctrl+Alt+L"), active: () => false, onRun: () => void import("../../../chat/selection/add").then((m) => m.addSelectionToChat()) });
  // Hidden while this computer has no voice of its own (aloud-mark.css).
  kastenGroup.addItem("kasten-aloud", { icon: ALOUD_ICON, label: "Read aloud", active: () => false, onRun: () => readAloud("here") });
  // The highlight colours and a comment: shown on a page kept from the web only.
  addHighlightItems(kastenGroup);
  // What plugins that are on add over a selection (Send to LaTeX).
  const kasten = builder.getGroup("kasten");
  for (const tool of selectionTools()) {
    kasten.addItem(`kasten-plugin-${tool.id}`, { icon: tool.icon, label: tool.label, active: () => false, onRun: (ctx: Ctx) => tool.run(selectionMarkdown(ctx)) });
  }}

/** The bar's groups of buttons, in order. */
export function toolbarGroups(): ToolbarGroup[] {
  const builder = new ToolbarBuilder();
  builder
    .addGroup("formatting", "Formatting")
    .addItem("bold", markItem("strong", toggleStrongCommand.key, BOLD_ICON, "Bold", "Ctrl+B"))
    .addItem("italic", markItem("emphasis", toggleEmphasisCommand.key, ITALIC_ICON, "Italic", "Ctrl+I"))
    .addItem("strikethrough", markItem("strike_through", toggleStrikethroughCommand.key, STRIKE_ICON, "Strikethrough", "Ctrl+Shift+S"));
  builder
    .addGroup("function", "Code and link")
    .addItem("code", { icon: CODE_ICON, label: "Inline code", shortcut: shortcut("Ctrl+E"), toggles: true, active: (ctx) => markActive(ctx, "inlineCode"), onRun: runCode })
    .addItem("link", { icon: LINK_ICON, label: "Link", shortcut: shortcut("Ctrl+K"), active: (ctx) => markActive(ctx, "link"), onRun: (ctx) => void linkPicked(ctx) });
  buildToolbar(builder);
  return builder.build();
}
