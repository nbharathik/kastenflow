// The keyboard of the editor: Google Slides' shortcuts for formatting, lists
// and indent, plus what the arrow, delete and select-all keys do already.

import { baseKeymap, chainCommands, deleteSelection, joinBackward, selectNodeBackward } from "prosemirror-commands";
import { redo, undo, undoDepth } from "prosemirror-history";
import { keydownHandler } from "prosemirror-keymap";
import { Plugin } from "prosemirror-state";

import { backspaceStart, enter, indent, moveParagraphs, setAlign, softBreak, toggleList } from "./block-commands.ts";
import { linkAtSelection } from "./format-state.ts";
import { type Command, clearFormatting, toggleFlag, toggleScript } from "./mark-commands.ts";
import { attrsOf } from "./schema.ts";
import { type EditorContext, selectedParagraphs, wholeText } from "./selection-info.ts";

/** What the editor's keys ask of whoever hosts it. */
export interface KeyHooks {
  /** Escape: leave the text. */
  escape(): void;
  /** Mod-k: the host asks for an address and calls back with it. `current` is the link the selection is in. */
  linkRequest(current: string | null): void;
  /** Whether an address typed before Enter becomes a link. */
  autoLinks?(): boolean;
  /**
   * For the editor of a cell of a table: Tab and Shift+Tab (`tab`) and Enter (`enter`) belong to the table, which commits the words and moves
   * to another cell, and Shift+Enter is the paragraph break. The other keys are the text's.
   */
  cellKeys?: CellKeys;
  /** For a box on a slide: Tab and Enter may go on to the next box. Without them they are the text's own. */
  boxKeys?: BoxKeys;
}

/** What the table does with the keys that move between cells. */
export interface CellKeys {
  tab(back: boolean): void;
  enter(): void;
}

/** What the slide does with the keys that go from one box to the next. Each answers whether it took the key; when not, it is the text's. */
export interface BoxKeys {
  /** Tab outside a list (in one it indents the item); `back` for Shift+Tab. */
  tab(back: boolean): boolean;
  /** Enter, wherever the caret is. */
  enter(): boolean;
  /** Undo in a box that is empty and has nothing of its own to undo. */
  undo(): boolean;
}

/** Whether the selection begins in an item of a list. */
const inList: Command = (state) => {
  const first = selectedParagraphs(state)[0];
  return first !== undefined && attrsOf(first.node).list !== null;
};

/**
 * The key bindings. Shifted keys arrive in upper case (or as a symbol, for
 * digits), so those are bound in both forms.
 */
export function keyBindings(ctx: EditorContext, hooks: KeyHooks): Record<string, Command> {
  const custom: Record<string, Command> = {};
  const bind = (keys: string[], command: Command): void => {
    for (const key of keys) custom[key] = command;
  };
  const letter = (key: string, command: Command): void => bind([`Mod-${key}`, `Mod-${key.toUpperCase()}`], command);
  const shifted = (key: string, command: Command): void => bind([`Mod-Shift-${key}`, `Mod-Shift-${key.toUpperCase()}`], command);

  letter("b", toggleFlag("bold", ctx));
  letter("i", toggleFlag("italic", ctx));
  letter("u", toggleFlag("underline", ctx));
  shifted("x", toggleFlag("strike", ctx));
  shifted("e", setAlign("center"));
  shifted("l", setAlign("left"));
  shifted("r", setAlign("right"));
  shifted("j", setAlign("justify"));
  bind(["Mod-.", "Mod->"], toggleScript("super", ctx));
  bind(["Mod-,", "Mod-<"], toggleScript("sub", ctx));
  bind(["Mod-Shift-7", "Mod-Shift-&"], toggleList("number", ctx));
  bind(["Mod-Shift-8", "Mod-Shift-*"], toggleList("bullet", ctx));
  letter("k", (state) => {
    hooks.linkRequest(linkAtSelection(state));
    return true;
  });
  bind(["Tab", "Alt-Shift-ArrowRight"], indent(1));
  bind(["Shift-Tab", "Alt-Shift-ArrowLeft"], indent(-1));
  bind(["Alt-Shift-ArrowUp"], moveParagraphs(-1));
  bind(["Alt-Shift-ArrowDown"], moveParagraphs(1));
  bind(["Enter"], enter(ctx, hooks.autoLinks));
  bind(["Shift-Enter"], softBreak);
  bind(["Backspace"], chainCommands(deleteSelection, backspaceStart(ctx), joinBackward, selectNodeBackward));
  // Local history: while the box is being edited, undo is the box's own, even when it has nothing left to undo,
  // so the host's undo never acts on the deck under the words being typed.
  // An empty box with nothing of its own to undo has no such words: there it may be the host's.
  bind(["Mod-z"], (state, dispatch) => {
    if (undoDepth(state) === 0 && state.doc.textContent === "" && hooks.boxKeys?.undo()) return true;
    return undo(state, dispatch) || true;
  });
  bind(["Mod-y", "Mod-Shift-z", "Mod-Shift-Z"], (state, dispatch) => redo(state, dispatch) || true);
  letter("a", (state, dispatch) => {
    dispatch?.(state.tr.setSelection(wholeText(state)));
    return true;
  });
  bind(["Escape"], () => {
    hooks.escape();
    return true;
  });
  bind(["Mod-\\"], clearFormatting);
  const box = hooks.boxKeys;
  if (box) {
    bind(["Tab"], (state, dispatch) => (!inList(state) && box.tab(false)) || indent(1)(state, dispatch));
    bind(["Shift-Tab"], (state, dispatch) => (!inList(state) && box.tab(true)) || indent(-1)(state, dispatch));
    const text = enter(ctx, hooks.autoLinks);
    bind(["Enter"], (state, dispatch) => box.enter() || text(state, dispatch));
  }
  // In a cell the keys that move between cells are the table's; the paragraph break moves to Shift-Enter.
  const cell = hooks.cellKeys;
  if (cell) {
    const take = (move: () => void): Command => () => {
      move();
      return true;
    };
    bind(["Tab"], take(() => cell.tab(false)));
    bind(["Shift-Tab"], take(() => cell.tab(true)));
    bind(["Enter"], take(() => cell.enter()));
    bind(["Shift-Enter"], enter(ctx, hooks.autoLinks));
  }
  return { ...baseKeymap, ...custom };
}

/**
 * Handles the keys. A key the editor takes goes no further, so that the
 * host's own shortcuts (its undo, above all) do not act on it as well.
 */
export function keysPlugin(bindings: Record<string, Command>): Plugin {
  const handle = keydownHandler(bindings);
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        const handled = handle(view, event);
        if (handled) event.stopPropagation();
        return handled;
      },
    },
  });
}
