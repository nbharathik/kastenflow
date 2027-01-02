// Notion's keyboard shortcuts for the page editor. They run on DOM keydown,
// before Milkdown's keymaps, so Notion's meaning wins where the two differ:
// Ctrl+Alt+4 makes a to-do here, not a level-4 heading. Keys the page itself
// handles (Ctrl+K without a selection opens search) fall through.

import { LEAVE_EDITOR } from "../../leave-editor";
import { useShell } from "../../../../lib/store";
import { commandsCtx, type CmdKey } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { toggleStrikethroughCommand } from "@milkdown/kit/preset/gfm";
import { chainCommands, toggleMark } from "@milkdown/kit/prose/commands";
import { keydownHandler } from "@milkdown/kit/prose/keymap";
import { NodeSelection, Plugin, PluginKey, type Command } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { applyColor, lastColor } from "../blocks/color";
import { openPickedDay } from "../blocks/date-mention";
import { openFormula, pickFormula } from "../blocks/inline-picked";
import { openPickedLink } from "../blocks/open-link";
import { backspaceInToggle, enterInToggle } from "../blocks/toggle-keys";
import { flipToggleAt } from "../blocks/folds";
import { backspaceInTitle, deleteInTitle, enterInTitle } from "../blocks/title-keys";
import { enterBesideEmbed, pickEmbed } from "./beside-embed";
import { copyLinkHere } from "./block-link";
import { openBlockMenu } from "./block-menu";
import { currentBlock, editSelectedBlock, extendBlockSelection, moveBlock, selectCurrentBlock, stepBlockSelection } from "./block-nav";
import { pickedBlocks } from "./block-range";
import type { BlockKind } from "./catalog";
import { backspaceBetweenLists } from "./join-lists";
import { backToCaret, lineBelow, passBlock, passBlocks } from "./pass-blocks";
import { deleteRange, duplicateSelected, groupSelected, leaveRange, turnSelected } from "./range-keys";
import { upToTitle } from "./leave-top";
import { emptyLinkField, linkPicked } from "./link-keys";
import { selectMore } from "./select-page";
import { backspaceAtStart, deleteAtItemEnd, enterInTodo, newLine, stopAtColumnEdge } from "./structure-keys";
import { moveLine } from "../tables/move-keys";
import { composing } from "../ui/ime";

/** Ctrl+Alt+digit turns the block into Notion's kind for that digit. */
const DIGITS: Record<string, BlockKind> = {
  "0": "text",
  "1": "h1",
  "2": "h2",
  "3": "h3",
  "4": "todo",
  "5": "bullet",
  "6": "numbered",
  "7": "toggle",
  "8": "code",
};

const underline: Command = (state, dispatch) => {
  const type = state.schema.marks.underline;
  return type ? toggleMark(type)(state, dispatch) : false;
};

/** Ctrl+E: the picked words as code. The kit's own takes a link and a colour off them. */
export const inlineCode: Command = (state, dispatch) => {
  const type = state.schema.marks.inlineCode;
  return type && !state.selection.empty ? toggleMark(type)(state, dispatch) : false;
};

/** Ctrl+Shift+H: the last colour picked, on the selection or what is typed next. */
const highlight: Command = (state, dispatch) => {
  const { mark, color } = lastColor();
  const type = state.schema.marks[mark];
  if (!type) return false;
  const { from, to, empty } = state.selection;
  const already = !empty && state.doc.rangeHasMark(from, to, type);
  dispatch?.(applyColor(state, type, already ? null : color));
  return true;
};

/** Ctrl+Enter: ticks the to-do around the caret, or folds its toggle. */
const flip: Command = (state, dispatch, view) => {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === "list_item" && typeof node.attrs.checked === "boolean") {
      dispatch?.(state.tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: !node.attrs.checked }));
      return true;
    }
    // Toggles are found by position within this editor: another pane's page can have one at the same place.
    if (node.type.name === "toggle" || (node.type.name === "callout" && node.attrs.fold !== "")) return view ? flipToggleAt($from.before(depth), view) : false;
  }
  return false;
};

/** Keys typed while a whole block, or several, are selected: Enter edits
 * them, letters are ignored rather than replacing the blocks. */
function guardSelectedBlock(view: EditorView, event: KeyboardEvent): boolean {
  // A formula or a link picked in a line is no block: Enter opens it, and letters go after it (blocks/inline-picked.ts).
  if (view.state.selection instanceof NodeSelection && view.state.selection.node.isInline) return false;
  if (!pickedBlocks(view.state.selection)) return false;
  if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) return lineBelow(view.state, view.dispatch) || editSelectedBlock(view.state, view.dispatch);
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
}

function bindings(ctx: Ctx): Record<string, Command> {
  const run =
    (key: CmdKey<unknown>): Command =>
    () =>
      ctx.get(commandsCtx).call(key);
  const map: Record<string, Command> = {
    "Mod-u": underline,
    "Mod-Shift-s": run(toggleStrikethroughCommand.key),
    "Mod-Shift-x": run(toggleStrikethroughCommand.key),
    "Mod-e": inlineCode,
    "Mod-k": () => linkPicked(ctx),
    "Mod-Shift-h": highlight,
    "Mod-d": duplicateSelected,
    "Mod-Alt-t": groupSelected,
    "Mod-Alt-k": (_state, dispatch, view) => (view && dispatch ? copyLinkHere(view) : false),
    "Mod-Shift-ArrowUp": moveBlock(-1),
    "Mod-Shift-ArrowDown": moveBlock(1),
    "Alt-Shift-ArrowUp": chainCommands(moveLine("row", -1), moveBlock(-1)),
    "Alt-Shift-ArrowDown": chainCommands(moveLine("row", 1), moveBlock(1)),
    "Mod-a": selectMore,
    ArrowUp: (state, dispatch, view) => passBlock(-1)(state, dispatch, view) || stepBlockSelection(-1)(state, dispatch, view) || upToTitle(state, dispatch, view),
    ArrowDown: (state, dispatch, view) => passBlock(1)(state, dispatch, view) || stepBlockSelection(1)(state, dispatch, view),
    ArrowLeft: (state, dispatch, view) => pickFormula(-1)(state, dispatch, view) || passBlock(-1, true)(state, dispatch, view),
    ArrowRight: (state, dispatch, view) => pickFormula(1)(state, dispatch, view) || passBlock(1, true)(state, dispatch, view),
    // With blocks selected, Shift and an arrow grow the selection; in text they select text as usual.
    "Shift-ArrowUp": extendBlockSelection(-1),
    "Shift-ArrowDown": extendBlockSelection(1),
    // In focus mode it is the way out, also with the caret in the text.
    Escape: (state, dispatch, view) =>
      backToCaret(state, dispatch, view) || leaveRange(state, dispatch, view) || leaveFocus(dispatch !== undefined) || leaveEditor(dispatch && view) || selectCurrentBlock(state, dispatch, view),
    "Mod-Enter": flip,
    Enter: (state, dispatch, view) => openFormula(state, dispatch, view) || openPickedDay(state, dispatch, view) || openPickedLink(state, dispatch, view) || enterInTitle(state, dispatch, view) || enterBesideEmbed(state, dispatch, view) || enterInTodo(state, dispatch, view) || enterInToggle(state, dispatch, view),
    "Shift-Enter": (state, dispatch, view) => enterInTitle(state, dispatch, view) || enterBesideEmbed(state, dispatch, view) || newLine(state, dispatch, view),
    Backspace: (state, dispatch, view) => deleteRange(state, dispatch, view) || backspaceInTitle(state, dispatch, view) || backspaceInToggle(state, dispatch, view) || backspaceAtStart(state, dispatch, view) || pickEmbed(-1)(state, dispatch, view) || backspaceBetweenLists(state, dispatch, view) || stopAtColumnEdge("start")(state, dispatch, view),
    Delete: (state, dispatch, view) => deleteRange(state, dispatch, view) || deleteInTitle(state, dispatch, view) || deleteAtItemEnd(state, dispatch, view) || pickEmbed(1)(state, dispatch, view) || stopAtColumnEdge("end")(state, dispatch, view),
  };
  for (const [digit, kind] of Object.entries(DIGITS)) map[`Mod-Alt-${digit}`] = turnSelected(kind);
  return map;
}

/** Ctrl+/ opens the block menu for the block around the caret, or for the blocks selected. */
function openMenuHere(view: EditorView): boolean {
  const picked = pickedBlocks(view.state.selection);
  // Several blocks picked have no one block around them.
  const at = picked?.from ?? currentBlock(view.state)?.pos;
  if (at === undefined) return false;
  const caret = (() => {
    try {
      return view.coordsAtPos(view.state.selection.from);
    } catch {
      return view.dom.getBoundingClientRect();
    }
  })();
  openBlockMenu(view, at, () => caret, picked && picked.count > 1 ? picked : undefined);
  return true;
}

/** Escape in the text brings the window back first; ProseMirror keeps the key from the window's own shortcuts. */
function leaveFocus(run: boolean): boolean {
  const { focusMode, toggleFocus } = useShell.getState();
  if (focusMode && run) toggleFocus();
  return focusMode;
}

/** Goes back to what the note is shown in, where that takes the keys (a card on a whiteboard). */
const leaveEditor = (view: EditorView | undefined): boolean => Boolean(view) && !view!.dom.dispatchEvent(new CustomEvent(LEAVE_EDITOR, { bubbles: true, cancelable: true }));

const keys = $prose((ctx) => {
  let handle: ((view: EditorView, event: KeyboardEvent) => boolean) | null = null;
  return new Plugin({
    key: new PluginKey("KASTEN_NOTION_KEYMAP"),
    props: {
      handleDOMEvents: {
        keydown: (view, event) => {
          // Keys of an input method's composition are its own (Enter confirms a word).
          if (composing(event)) return false;
          // Escape and then Tab leaves the text everywhere, a list too, where Tab would else move the picked item in.
          if (event.key === "Tab" && view.state.selection instanceof NodeSelection && !view.state.selection.node.isInline) return true;
          // In a peek the second Escape, with the block picked, is the peek's: it closes.
          if (event.key === "Escape" && view.state.selection instanceof NodeSelection && view.dom.closest(".kasten-peek-body")) return true;
          handle ??= keydownHandler({ ...bindings(ctx), "Mod-/": (_s, _d, v) => (v ? openMenuHere(v) : false) });
          const used = guardSelectedBlock(view, event) || handle(view, event);
          // Returning true only stops ProseMirror; the browser's own action must stop too.
          if (used) event.preventDefault();
          return used;
        },
      },
    },
  });
});

/** The keys, with what they remember (pass-blocks.ts). */
export const notionKeymap = [passBlocks, keys, emptyLinkField].flat();
