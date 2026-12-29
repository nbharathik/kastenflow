// The nine menus of the menu bar, File to Help. Each is built when it is
// opened, from the command list and the sub-menus in the items-* modules.

import { chromeOf } from "../chrome/chrome.ts";
import { type CommandContext, textFormat } from "../commands/index.ts";
import { seeAsItems } from "../see-as/items.ts";
import type { MenuItem } from "../ui/Menu.tsx";
import { SEPARATOR, commandItem, groups, plainItem, submenu } from "./build.ts";
import { historyLabel } from "./history-label.ts";
import { alignHorizontalItems, alignVerticalItems, distributeItems, orderItems, rotateItems, togetherItems } from "./items-arrange.ts";
import { tableItems } from "./items-cells.ts";
import { insertGroupItems } from "./items-insert.tsx";
import { layoutItems } from "./items-layout.ts";
import { keepSlideItems, moveSlideItems, newSlidesItems, stepItems } from "./items-slide.ts";
import { textFormatRows } from "../text-ui/items.ts";
import { alignItems, indentItems, markItems } from "./items-text.ts";
import { viewModeItems, zoomItems } from "./items-view.ts";

export interface BarMenu {
  id: string;
  label: string;
  /** The rows, built from the state as it is now. */
  items(): MenuItem[];
}

function fileItems(ctx: CommandContext): MenuItem[] {
  const { exportAs, print, home, fileItems: hostItems } = ctx.ui.actions;
  return groups(
    home ? [commandItem("view.home", ctx)] : [],
    [commandItem("slide.new", ctx), commandItem("slide.duplicate", ctx)],
    [submenu("import", "Import", [commandItem("file.import-pptx", ctx), commandItem("file.import-markdown", ctx)], "file-plus")],
    [commandItem("file.page-setup", ctx)],
    // The deck's look as a template of your own, and a template put on this deck (both need a host that keeps templates).
    [commandItem("deck.save-template", ctx), commandItem("deck.apply-template", ctx)],
    // The saved versions of the deck (needs a host that keeps them).
    [commandItem("deck.history", ctx), ...(ctx.session.host.keep?.version ? [commandItem("deck.keep-version", ctx)] : []), commandItem("deck.scripts", ctx)],
    [commandItem("file.export", ctx, { disabledIf: !exportAs }), commandItem("file.print", ctx, { disabledIf: !print })],
    // What the host does with the deck's file.
    hostItems?.().map(({ id, label, run, ...more }) => plainItem(id, label, run, more)),
  );
}

/** Copy, cut and paste act on the words when a text box is open, and otherwise on the slides of the filmstrip or the grid, or the elements of the slide. */
function clipboardItems(ctx: CommandContext): MenuItem[] {
  const text = ctx.ui.state.text;
  if (!text) return ["edit.cut", "edit.copy", "edit.paste", "edit.paste-in-place"].map((id) => commandItem(id, ctx));
  const word = (kind: "cut" | "copy") => () => void document.execCommand(kind);
  return [
    commandItem("edit.cut", ctx, { run: word("cut") }),
    commandItem("edit.copy", ctx, { run: word("copy") }),
    commandItem("edit.paste", ctx, { run: () => void navigator.clipboard?.readText().then((words) => words && text.insertText(words), () => {}) }),
  ];
}

function editItems(ctx: CommandContext): MenuItem[] {
  const { undoLabel, redoLabel } = ctx.session.state;
  const text = ctx.ui.state.text;
  return groups(
    [commandItem("edit.undo", ctx, { label: historyLabel("Undo", undoLabel) }), commandItem("edit.redo", ctx, { label: historyLabel("Redo", redoLabel) })],
    clipboardItems(ctx),
    [
      commandItem("edit.duplicate", ctx, { disabledIf: text !== null }),
      commandItem("edit.delete", ctx, { disabledIf: text !== null }),
      commandItem("edit.select-all", ctx),
    ],
    [commandItem("edit.find", ctx), commandItem("view.history-panel", ctx)],
  );
}

/** Short enough for a low window: what is used most stands in it, the rest is in the sub-menus. */
function viewItems(ctx: CommandContext): MenuItem[] {
  const disabledIf = !ctx.ui.actions.present;
  const all = (...ids: string[]) => ids.map((id) => commandItem(id, ctx));
  return groups(
    [submenu("zoom", "Zoom", zoomItems(ctx), "zoom-in"), submenu("views", "Views", viewModeItems(ctx), "presentation"), submenu("see-as", "See it as…", seeAsItems(ctx), "eye")],
    [
      ...all("view.notes", "view.filmstrip", "view.format-panel"),
      submenu(
        "panels",
        "Panels",
        all("view.themes-panel", "view.ideas-panel", "view.motion-panel", "view.steps-panel", "view.comments-panel", "view.access-panel", "view.history-panel", "view.ai-panel", ...(ctx.session.host.notesPanel ? ["view.deck-notes"] : [])),
        "panel-right",
      ),
    ],
    [
      submenu("guides", "Rulers & guides", all("view.snap", "view.guides", "view.rulers", "view.grid-lines"), "ruler"),
      commandItem("lint.badges", ctx),
      commandItem("view.density", ctx, { checked: chromeOf(ctx.ui).state.density === "compact" }),
      commandItem("view.format-bar", ctx, { checked: chromeOf(ctx.ui).state.formatBar }),
    ],
    [
      commandItem("view.full-screen", ctx),
      submenu("present", "Present", ["view.present", "view.present-start", "view.presenter", "view.rehearse", "view.present-scroll"].map((id) => commandItem(id, ctx, { disabledIf })), "monitor-play"),
    ],
  );
}

/** Two levels: the groups of things to insert, each opening onto its items; then the gallery that finds any of them, and a new slide. */
function insertItems(ctx: CommandContext): MenuItem[] {
  return groups(insertGroupItems(ctx), [commandItem("insert.palette", ctx), commandItem("slide.new", ctx), commandItem("insert.reuse-slide", ctx)]);
}

function formatItems(ctx: CommandContext): MenuItem[] {
  const disabledIf = !textFormat.canFormat(ctx);
  return groups(
    [submenu("text", "Text", markItems(ctx), "type"), submenu("align", "Align & indent", [...alignItems(ctx), SEPARATOR, ...indentItems(ctx)], "text-align-start")],
    // Bullets and numbering, line and paragraph spacing, text fitting, raised and lowered words, case and what is corrected as one types.
    textFormatRows(ctx),
    [commandItem("text.highlight", ctx, { disabledIf }), commandItem("text.highlight-none", ctx, { disabledIf })],
    // The looks of one thing laid on another: the brush that waits for the next click, or the two keys that hold a format and lay it.
    [commandItem("format.paint", ctx, { checked: null }), commandItem("text.paint-copy", ctx), commandItem("text.paint-paste", ctx)],
    // The cells picked in a table.
    [submenu("table", "Table", tableItems(ctx), "table")],
    [commandItem("text.clear", ctx, { disabledIf }), commandItem("text.link", ctx, { disabledIf })],
  );
}

function slideItems(ctx: CommandContext): MenuItem[] {
  const all = (...ids: string[]) => ids.map((id) => commandItem(id, ctx));
  return groups(
    [
      commandItem("slide.new", ctx),
      submenu("new-slides", "New slides start as", newSlidesItems(ctx), "plus"),
      ...all("slide.duplicate", "slide.delete", "slide.skip"),
      submenu("move", "Move slide", moveSlideItems(ctx), "arrow-up"),
      submenu("aside", "Keep for later", [...all("slide.archive", "slide.archive-copy", "slide.backup"), ...keepSlideItems(ctx)], "archive"),
    ],
    [submenu("steps", "Steps", stepItems(ctx), "list"), ...all("slide.transition", "slide.background", "slide.header-footer")],
    // The layouts: one picked from the list, or from the dialog; saving this slide as one; then what is done with those there are.
    [
      submenu("apply-layout", "Apply layout", layoutItems(ctx), "layout-template"),
      ...all("slide.layout", "slide.save-as-layout"),
      submenu("layouts", "Edit layouts", all("layout.edit", "slide.reset-layout", "layout.manage", "layout.import"), "pen-line"),
    ],
    all("slide.master", "slide.theme"),
  );
}

function arrangeItems(ctx: CommandContext): MenuItem[] {
  return groups(
    [
      submenu("order", "Order", orderItems(ctx), "bring-to-front"),
      submenu("align-h", "Align horizontally", alignHorizontalItems(ctx), "align-center-vertical"),
      submenu("align-v", "Align vertically", alignVerticalItems(ctx), "align-center-horizontal"),
      submenu("distribute", "Distribute", distributeItems(ctx), "align-horizontal-distribute-center"),
      submenu("rotate", "Rotate", rotateItems(ctx), "rotate-cw"),
    ],
    togetherItems(ctx),
    ["arrange.group", "arrange.ungroup", "arrange.ungroup-composite", "arrange.lock"].map((id) => commandItem(id, ctx)),
  );
}

/** Help from the assistant (where the host has one) and the brand kit (where the host keeps one): their own group at the end of Tools. */
function aiAndBrandItems(ctx: CommandContext): MenuItem[] {
  const { ai, brand } = ctx.session.host;
  const tasks = ["ai.rewrite", "ai.shorten", "ai.bullets", "ai.grammar", "ai.design-slide", "ai.design-deck", "ai.review-design", "ai.layout", "ai.notes", "ai.build", "ai.check"];
  return [...(ai ? [submenu("write-with-ai", "Write with AI", tasks.map((id) => commandItem(id, ctx)), "sparkles")] : [commandItem("ai.design-slide", ctx)]), ...(brand ? [commandItem("deck.brand-kit", ctx)] : [])];
}

/** The menus in the order of the bar. */
export function barMenus(ctx: CommandContext): BarMenu[] {
  return [
    { id: "file", label: "File", items: () => fileItems(ctx) },
    { id: "edit", label: "Edit", items: () => editItems(ctx) },
    { id: "view", label: "View", items: () => viewItems(ctx) },
    { id: "insert", label: "Insert", items: () => insertItems(ctx) },
    { id: "format", label: "Format", items: () => formatItems(ctx) },
    { id: "slide", label: "Slide", items: () => slideItems(ctx) },
    { id: "arrange", label: "Arrange", items: () => arrangeItems(ctx) },
    { id: "tools", label: "Tools", items: () => groups([commandItem("edit.find", ctx), commandItem("deck.spelling", ctx), commandItem("deck.fonts", ctx), commandItem("deck.match-look", ctx), commandItem("lint.open", ctx), commandItem("lint.present", ctx), commandItem("view.access-panel", ctx), commandItem("agent.accept-all", ctx)], ctx.session.host.readPage ? [commandItem("page.update-all", ctx), commandItem("page.review-sources", ctx)] : [], aiAndBrandItems(ctx)) },
    { id: "help", label: "Help", items: () => [commandItem("view.palette", ctx), commandItem("view.menu-search", ctx), commandItem("help.shortcuts", ctx)] },
  ];
}
