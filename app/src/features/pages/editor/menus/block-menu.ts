// The block menu Notion opens from a block's grip: Turn into, Move to page,
// Colour, Duplicate and Delete.

import type { Node } from "@milkdown/kit/prose/model";
import { Selection, TextSelection, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { addColumn, canBeColumns, columnAt, MAX_COLUMNS, removeColumn, turnIntoColumns, withoutColumnsAt } from "../columns/edit";
import { setColumnsRatio } from "../columns/ops";
import { hasCaption, writeCaption } from "../blocks/picture-fields";
import { NOTION_COLORS, type NotionColor } from "../blocks/color";
import { takesAnimations } from "../blocks/animation-block";
import type { Rect } from "../ui/dom";
import { Popover, type MenuItem, type MenuSection } from "../ui/popover";
import { closesWith } from "../ui/close-with-editor";
import { animateText } from "./animate";
import { viewFromBlocks } from "../pick-links/plugin";
import { colorBlocks, deleteBlock, duplicateBlock, kindOfNode } from "./block-ops";
import { blocksIn, type BlocksAt } from "./block-range";
import { BLOCK_CHOICES, TURN_INTO, type BlockKind } from "./catalog";
import { headingNumber } from "../page-handle";
import { turnIntoLinks } from "../pages-view/ops";
import { tableMenuItems } from "../tables";
import { blockAskerFor, spotOf } from "./block-ask";
import { blockLinkAt } from "./block-link";
import { locationCopierFor } from "./location-link";
import { moverFor } from "../move-out/mover";
import { canGroup, colorBlockRange, deleteBlocks, duplicateBlocks, groupIntoToggle } from "./range-ops";
import { chain, turnInto, unwrapContainer } from "./transform";
import { turnBlocksInto } from "./turn-blocks";

const CONTAINERS = new Set(["callout", "toggle", "blockquote"]);
const colourName = (color: string) => color[0]!.toUpperCase() + color.slice(1);

/** Turns the whole block at `pos` into `kind`; containers give up their body first. */
export function turnBlockInto(view: EditorView, pos: number, kind: BlockKind): boolean {
  const { state } = view;
  const node = state.doc.nodeAt(pos);
  if (!node) return false;
  const current = kindOfNode(node, state.doc.resolve(pos).parent);
  if (current === kind) return true;
  const tr = state.tr;
  const steps = CONTAINERS.has(node.type.name) ? [unwrapContainer(pos)] : [];
  tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)));
  const done = chain(state, [...steps, turnInto(kind)], tr);
  if (!done) return false;
  view.dispatch(done.scrollIntoView());
  return true;
}

/** Colours every text in the block at `pos`, keeping the block selected. */
function colorBlock(view: EditorView, pos: number, mark: "text_color" | "bg_color", color: NotionColor | null): void {
  const { state } = view;
  const node = state.doc.nodeAt(pos);
  if (!node) return;
  const start = Selection.findFrom(state.doc.resolve(pos), 1, true);
  const end = Selection.findFrom(state.doc.resolve(pos + node.nodeSize), -1, true);
  if (!start || !end || end.to < start.from || end.to > pos + node.nodeSize) return;
  const tr = chain(state, [colorBlocks(mark, color)], state.tr.setSelection(TextSelection.between(start.$from, end.$to)));
  if (tr) view.dispatch(tr.setSelection(state.selection.map(tr.doc, tr.mapping)));
}

const hasText = (node: Node) => {
  let found = node.isTextblock;
  node.descendants((child) => !(found ||= child.isTextblock));
  return found;
};

export function colorSections(apply: (mark: "text_color" | "bg_color", color: NotionColor | null) => void): MenuSection[] {
  const rows = (mark: "text_color" | "bg_color", suffix: string): MenuItem[] =>
    [null, ...NOTION_COLORS].map((color) => ({
      key: `${mark}-${color ?? "default"}`,
      label: `${color ? colourName(color) : "Default"}${suffix}`,
      icon: "A",
      iconClass: `kasten-swatch kasten-${mark}-${color ?? "default"}`,
      onPick: () => apply(mark, color),
    }));
  return [
    { title: "Text colour", items: rows("text_color", "") },
    { title: "Background colour", items: rows("bg_color", " background") },
  ];
}

/** Turns every block of `range` into `kind`, in one step. */
export function turnBlocks(view: EditorView, range: BlocksAt, kind: BlockKind): boolean {
  const tr = turnBlocksInto(view.state, range, kind);
  if (!tr) return false;
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** "Put in a view", for blocks that are links to pages and nothing else. */
function viewItem(view: EditorView, pos: number, several: boolean): MenuItem[] {
  const put = viewFromBlocks(view, pos, several);
  return put ? [{ key: "put-in-view", label: "Put in a view", icon: "icon:list", onPick: put }] : [];
}

/** "Turn into columns" for blocks of the page; for a block in a column, or the columns themselves, what can be done to them. */
function columnItems(view: EditorView, range: BlocksAt): MenuItem[] {
  const { doc } = view.state;
  const send = (tr: Transaction | null) => void (tr && view.dispatch(tr));
  // A divider beside something divides nothing.
  if (range.count === 1 && doc.nodeAt(range.from)?.type.name === "hr") return [];
  if (canBeColumns(doc, range)) return [{ key: "columns", label: "Turn into columns", icon: "icon:split", onPick: () => send(turnIntoColumns(view.state, range)) }];
  const at = columnAt(doc, range.from);
  if (!at) return [];
  const whole = at.pos === range.from;
  const items: MenuItem[] = [];
  if (at.node.childCount < MAX_COLUMNS) items.push({ key: "column-add", label: "Add a column", icon: "icon:plus", onPick: () => send(addColumn(view.state, at.pos, at.index)) });
  items.push({ key: "column-remove", label: whole ? "Remove the last column" : "Remove this column", icon: "icon:minus", onPick: () => send(removeColumn(view.state, at.pos, at.index)) });
  if (at.node.attrs.ratio !== "") items.push({ key: "columns-equal", label: "Equal widths", icon: "icon:split", onPick: () => setColumnsRatio(at.pos, "")(view.state, view.dispatch) });
  items.push({ key: "columns-off", label: "Turn back into plain blocks", icon: "icon:text", onPick: () => send(withoutColumnsAt(view.state, at.pos)) });
  return [{ key: "columns", label: "Columns", icon: "icon:split", submenu: () => [{ items }] }];
}

/** "Turn into" with its choices, and "Move to page…"; a page of its own is the last thing blocks turn into. */
function turnAndMove(view: EditorView, range: BlocksAt, kinds: MenuItem[]): MenuItem[] {
  const mover = moverFor(view, range);
  const items = [...kinds];
  // A line across the page or a picture alone gives a page no title.
  if (mover?.hasWords) items.push({ key: "page", label: "Page", icon: "icon:page-plus", boxed: true, onPick: () => mover.move("new") });
  const rows: MenuItem[] = [];
  if (items.length > 0) rows.push({ key: "turn-into", label: "Turn into", icon: "icon:refresh", submenu: () => [{ items }] });
  if (mover) rows.push({ key: "move-to-page", label: "Move to page…", icon: "icon:move-to", onPick: () => mover.move("choose") });
  return rows;
}

/** The menu for several selected blocks: turn them all into something, colour
 * them, group them into a toggle, duplicate or delete them. */
function rangeSections(view: EditorView, range: BlocksAt): MenuSection[] {
  const { state } = view;
  const turnItems = TURN_INTO.map((kind) => {
    const choice = BLOCK_CHOICES.find((c) => c.key === kind)!;
    return { key: kind, label: choice.label, icon: choice.icon, boxed: true, onPick: () => turnBlocks(view, range, kind) };
  });
  const first: MenuItem[] = [...turnAndMove(view, range, turnItems), ...columnItems(view, range)];
  if (blocksIn(state.doc, range).some(hasText)) {
    first.push({ key: "color", label: "Colour", icon: "icon:palette", submenu: () => colorSections((mark, color) => colorBlockRange(view, range, mark, color)) });
  }
  first.unshift(...viewItem(view, range.from, true));
  if (canGroup(state, range)) first.push({ key: "group", label: "Group into toggle", icon: "icon:toggle", hint: "Ctrl+Alt+T", keys: ["Mod-Alt-t"], onPick: () => groupIntoToggle(range)(view.state, view.dispatch) });
  return [
    { items: first },
    {
      items: [
        { key: "duplicate", label: "Duplicate", icon: "icon:copy", hint: "Ctrl+D", keys: ["Mod-d"], onPick: () => duplicateBlocks(range)(view.state, view.dispatch) },
        { key: "delete", label: "Delete", icon: "icon:trash", hint: "Del", keys: ["Delete", "Backspace"], danger: true, onPick: () => deleteBlocks(range)(view.state, view.dispatch) },
      ],
    },
  ];
}

/** The menu for the block at `pos`, or for the several blocks of `range`. */
export function blockMenuSections(view: EditorView, pos: number, range?: BlocksAt): MenuSection[] {
  if (range && range.count > 1) return rangeSections(view, range);
  const node = view.state.doc.nodeAt(pos);
  if (!node) return [];
  const current = kindOfNode(node, view.state.doc.resolve(pos).parent);
  const turnItems = TURN_INTO.map((kind) => {
    const choice = BLOCK_CHOICES.find((c) => c.key === kind)!;
    return { key: kind, label: choice.label, icon: choice.icon, boxed: true, active: kind === current, onPick: () => turnBlockInto(view, pos, kind) };
  });
  const own = { from: pos, to: pos + node.nodeSize, count: 1 };
  const first: MenuItem[] = [...viewItem(view, pos, false), ...turnAndMove(view, own, current !== null ? turnItems : []), ...columnItems(view, own)];
  const copy = locationCopierFor(view);
  if (copy && node.type.name === "heading" && node.textContent.trim() !== "") {
    first.push({ key: "copy-location", label: "Copy link to this location", icon: "icon:link", onPick: () => copy({ text: node.textContent.trim(), nth: headingNumber(view.state.doc, pos) }) });
  }
  if (node.type.name === "pages_view") first.push({ key: "plain-links", label: "Turn into a list of links", icon: "icon:list", onPick: () => turnIntoLinks(view, pos) });
  const copyBlock = node.type.name === "heading" ? null : blockLinkAt(view, pos);
  if (copyBlock) first.push({ key: "copy-block-link", label: "Copy link to this block", icon: "icon:link", hint: "Ctrl+Alt+K", keys: ["Mod-Alt-k"], onPick: copyBlock });
  if (hasCaption(node) && view.editable) {
    first.unshift({ key: "caption", label: node.attrs.caption ? "Edit the caption" : "Add a caption", icon: "icon:text", onPick: () => writeCaption(view, pos) });
  }
  if (node.type.name === "table") first.push(...tableMenuItems(view, pos, node));
  if (hasText(node)) {
    first.push({
      key: "color",
      label: "Colour",
      icon: "icon:palette",
      submenu: () => colorSections((mark, color) => colorBlock(view, pos, mark, color)),
    });
  }
  // The page's AI panel, with this block as its context (the page hands over how; the Markdown is not touched).
  const ask = blockAskerFor(view);
  if (ask && spotOf(view.state.doc, pos)) {
    first.push({
      key: "ask-ai",
      label: "Ask AI",
      icon: "icon:sparkle",
      onPick: () => {
        const spot = spotOf(view.state.doc, pos);
        if (spot) ask(spot);
      },
    });
  }
  if (takesAnimations(view) && node.textContent.trim() !== "") {
    first.push({ key: "animate", label: "Animate this", icon: "icon:zap", onPick: () => animateText(view, pos, pos + node.nodeSize) });
  }
  return [
    { items: first },
    {
      items: [
        {
          key: "duplicate",
          label: "Duplicate",
          icon: "icon:copy",
          hint: "Ctrl+D",
          keys: ["Mod-d"],
          onPick: () => duplicateBlock(pos)(view.state, view.dispatch),
        },
        {
          key: "delete",
          label: "Delete",
          icon: "icon:trash",
          hint: "Del",
          keys: ["Delete", "Backspace"],
          danger: true,
          onPick: () => deleteBlock(pos)(view.state, view.dispatch),
        },
      ],
    },
  ];
}

/** Opens the block menu for the block at `pos` (or the blocks of `range`), under `anchor`. */
export function openBlockMenu(view: EditorView, pos: number, anchor: () => Rect, range?: BlocksAt): Popover {
  const menu = new Popover(blockMenuSections(view, pos, range), {
    anchor,
    ownKeys: true,
    label: "Block menu",
    onClose: () => view.isDestroyed || view.focus(),
  });
  return closesWith(view, menu);
}
