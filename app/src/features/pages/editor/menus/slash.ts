// The slash menu, as in Notion: type "/" at the start of a block or after a
// space, keep typing to filter, pick with Enter or a click. Picking removes
// the "/query" text and changes the block; Escape keeps the text as typed. A "/"
// that the "+" beside a block put in goes again when nothing is picked.

import type { Ctx } from "@milkdown/kit/ctx";
import { Plugin, PluginKey, TextSelection, type Command, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { composing } from "../ui/ime";
import { Popover, type MenuSection } from "../ui/popover";
import { writtenRect } from "../ui/written";
import { filesOf } from "../files";
import { linksOf } from "../links";
import { insertFiles, pickFiles } from "../paste-files";
import { inColumn, insertColumns } from "../columns/ops";
import { startPagesView } from "../pages-view/ops";
import { smartPage } from "../sections/smart-page";
import { takesAnimations } from "../blocks/animation-block";
import { onlySlash, templatePickerOf } from "../template-pick";
import { startAnimation } from "./animate";
import { askForBlock } from "../widgets/ask-place";
import { insertWidget } from "../widgets/insert";
import { colorBlocks, insertBlock } from "./block-ops";
import { askFromCursor } from "../ai/ask-here";
import { readActions, withActions } from "./ai-choices";
import { goesOn, matchChoices, viewChoices, slashChoices, type Choice } from "./catalog";
import { startCitePick } from "../cite/cite-pick";
import { startDeckPick } from "./deck-pick";
import { placeEmbed } from "./embed-spot";
import { startLink } from "./mention";
import { whenLeft, withoutMark } from "./own-mark";
import { startSmartPick } from "./smart-pick";
import { isFixedText } from "./places";
import { habit, recentChoices, rememberPick } from "./recents";
import { turnInto } from "./transform";

interface SlashState {
  /** Where the "/" is while the menu is open. */
  from: number | null;
  /** The "/" was not typed: the "+" handle put it there. */
  ours?: boolean;
}

type SlashMeta = { open: number; ours?: boolean } | { close: true };

export const slashKey = new PluginKey<SlashState>("KASTEN_SLASH");

const CLOSED: SlashState = { from: null };
const MAX_QUERY = 40;

/** The text typed after the "/", or null when the menu is closed. */
export function slashQuery(state: EditorState): string | null {
  const from = slashKey.getState(state)?.from;
  if (from == null) return null;
  return state.doc.textBetween(from + 1, state.selection.head, "\n", "￼");
}

/** Whether a "/" typed at `pos` opens the menu: in a text block that is not
 * code, a title or a table cell, at its start or after a space. */
export function slashAllowed(state: EditorState, pos: number): boolean {
  const $pos = state.doc.resolve(pos);
  if (!$pos.parent.isTextblock || $pos.parent.type.spec.code || isFixedText($pos)) return false;
  const before = $pos.parent.textBetween(Math.max(0, $pos.parentOffset - 1), $pos.parentOffset, "\n", "￼");
  return before === "" || /\s/.test(before);
}

function nextState(tr: Transaction, prev: SlashState, state: EditorState, choices: () => readonly Choice[]): SlashState {
  const meta = tr.getMeta(slashKey) as SlashMeta | undefined;
  if (meta && "close" in meta) return CLOSED;
  if (meta && "open" in meta) return { from: meta.open, ours: meta.ours };
  if (prev.from === null) return prev;
  const mapped = tr.mapping.mapResult(prev.from, 1);
  const from = mapped.pos;
  const { selection, doc } = state;
  if (mapped.deleted || !selection.empty || selection.head <= from) return CLOSED;
  if (doc.textBetween(from, from + 1) !== "/" || doc.resolve(from).parent !== selection.$head.parent) return CLOSED;
  const query = doc.textBetween(from + 1, selection.head, "\n", "￼");
  // A space right after "/", or one after a query that finds nothing, means plain text.
  if (/^\s/.test(query) || query.length > MAX_QUERY) return CLOSED;
  if (/\s$/.test(query) && !goesOn(choices(), query)) return CLOSED;
  return { from, ours: prev.ours };
}

/** Types a "/" at `pos` (inside an empty or new block) and opens the menu, as the "+" handle does. */
export function startSlash(view: EditorView, pos: number): void {
  const tr = view.state.tr.insertText("/", pos);
  tr.setSelection(TextSelection.create(tr.doc, pos + 1)).setMeta(slashKey, { open: pos, ours: true } satisfies SlashMeta);
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** The command behind a menu choice. */
export function choiceCommand(choice: Choice, ctx: Ctx): Command {
  const { action } = choice;
  if (action.type === "turn") return turnInto(action.kind);
  if (action.type === "insert") return insertBlock(action.kind, ctx);
  if (action.type === "files") {
    return (_state, _dispatch, view) => {
      const provider = filesOf(ctx);
      if (!view || !provider) return false;
      pickFiles((files) => void insertFiles(view, provider, files, view.state.selection.from));
      return true;
    };
  }
  if (action.type === "ai") {
    const { action: asked } = action;
    return (_state, _dispatch, view) => Boolean(view && askFromCursor(view, { kind: asked }));
  }
  if (action.type === "ai-action") {
    const { action: picked } = action;
    return (_state, _dispatch, view) => Boolean(view && askFromCursor(view, { kind: "action", action: picked }));
  }
  if (action.type === "template") {
    return () => {
      const pick = templatePickerOf(ctx);
      pick?.();
      return Boolean(pick);
    };
  }
  if (action.type === "smart") return smartPage(ctx);
  if (action.type === "columns") return insertColumns(action.count);
  if (action.type === "pages-view") return (_state, _dispatch, view) => Boolean(view && startPagesView(view));
  if (action.type === "project-view") {
    return (state, _dispatch, view) => {
      if (view) placeEmbed(view, state.selection.from, action.value);
      return Boolean(view);
    };
  }
  if (action.type === "widget") {
    if ("ask" in action) return (_state, _dispatch, view) => Boolean(view && askForBlock(view, ctx));
    return insertWidget(action.source(), action.open ? "settings" : undefined);
  }
  if (action.type === "plugin") {
    const { run } = action;
    return (state, _dispatch, view) => {
      run(view ? { view, ctx, from: state.selection.from } : undefined);
      return true;
    };
  }
  if (action.type === "deck") {
    return (state, _dispatch, view) => {
      if (view) startDeckPick(view, ctx, state.selection.from);
      return Boolean(view);
    };
  }
  if (action.type === "animation") {
    const { how } = action;
    return (state, _dispatch, view) => {
      if (view) startAnimation(view, how, state.selection.from);
      return Boolean(view);
    };
  }
  if (action.type === "smart-block") {
    return (state, _dispatch, view) => {
      if (view) startSmartPick(view, ctx, state.selection.from);
      return Boolean(view);
    };
  }
  if (action.type === "cite") {
    return (_state, _dispatch, view) => {
      if (view) startCitePick(view);
      return Boolean(view);
    };
  }
  if (action.type === "link") {
    const { mode, view: kind } = action;
    return (state, _dispatch, view) => {
      if (view) startLink(view, state.selection.from, mode, kind);
      return Boolean(view);
    };
  }
  return colorBlocks(action.mark, action.color);
}

/** What the menu has on this page: with the views of its project, when it is in one. On the page that is Home its parts come first. */
const choicesOf = (ctx: Ctx): Choice[] => {
  const views = linksOf(ctx).projectViews?.() ?? [];
  const project = views.filter(({ home }) => !home);
  return [...viewChoices(views.filter(({ home }) => home)), ...withActions(slashChoices(), project.length > 0), ...viewChoices(project)];
};

/** What the page can take where the menu is open. */
interface Offers {
  templates: boolean;
  nested: boolean;
  animations: boolean;
  /** A model may be asked. */
  asks: boolean;
}

/** Menu sections for a query: Notion's sections when empty, best matches
 * first otherwise. "Template…", the animations and "Ask for a block" only when the page can take them. */
function sections(query: string, pick: (choice: Choice) => void, choices: readonly Choice[], { templates, nested, animations, asks }: Offers): MenuSection[] {
  // Columns do not nest, so the entries are not offered inside one.
  const found = matchChoices(choices, query, habit).filter(
    (choice) =>
      (templates || choice.action.type !== "template") &&
      (asks || choice.key !== "ask-block") &&
      !(nested && choice.action.type === "columns") &&
      (animations || choice.action.type !== "animation"),
  );
  const toItem = (choice: Choice) => ({ ...choice, boxed: true, onPick: () => pick(choice) });
  if (query.trim() !== "") return [{ items: found.map(toItem) }];
  const bySection = new Map<string, Choice[]>();
  for (const choice of found) bySection.set(choice.section, [...(bySection.get(choice.section) ?? []), choice]);
  const recent = recentChoices(found);
  const rest = [...bySection].map(([title, choices]) => ({ title, items: choices.map(toItem) }));
  return recent.length > 0 ? [{ title: "Recent", items: recent.map(toItem) }, ...rest] : rest;
}

class SlashMenuView {
  private popover: Popover | null = null;
  private query: string | null = null;

  constructor(
    private readonly ctx: Ctx,
    private readonly view: EditorView,
  ) {}

  update(): void {
    const query = slashQuery(this.view.state);
    if (query === null) {
      this.hide();
      return;
    }
    const offers = this.offers();
    if (!this.popover) {
      this.popover = new Popover(sections(query, this.pick, choicesOf(this.ctx), offers), {
        anchor: () => writtenRect(this.view, slashKey.getState(this.view.state)?.from),
        label: "Insert block",
        onClose: () => this.onPopoverClosed(),
      });
      this.readActions();
    } else if (query !== this.query) {
      this.popover.setSections(sections(query, this.pick, choicesOf(this.ctx), offers));
    } else {
      this.popover.position();
    }
    this.query = query;
  }

  private offers(): Offers {
    // Filling from a template needs an empty page: nothing but the "/query".
    const templates = templatePickerOf(this.ctx) !== null && onlySlash(this.view.state);
    const nested = inColumn(this.view.state.doc, this.view.state.selection.from);
    return { templates, nested, animations: takesAnimations(this.view), asks: linksOf(this.ctx).canAskForBlock?.() ?? false };
  }

  /** The AI actions are read each time, so one just kept is here; the menu has those of last time until then. */
  private readActions(): void {
    void readActions().then((changed) => {
      if (!changed || !this.popover || this.query === null) return;
      this.popover.setSections(sections(this.query, this.pick, choicesOf(this.ctx), this.offers()), true);
    });
  }

  /** Keys typed in the editor while the menu is open. */
  handleKey(event: KeyboardEvent): boolean {
    if (!this.popover) return false;
    if (event.key === "Escape") {
      this.close();
      return true;
    }
    if (!["ArrowDown", "ArrowUp", "Enter", "Tab"].includes(event.key)) return false;
    if (event.key === "Enter" && !this.popover.selected) {
      this.close();
      return false;
    }
    return this.popover.handleKey(event);
  }

  /** The keyboard is somewhere else now. */
  leave(): void {
    if (this.popover) this.close();
  }

  destroy(): void {
    this.hide();
  }

  private readonly pick = (choice: Choice) => this.run(choice);

  private run(choice: Choice): void {
    const { state } = this.view;
    const from = slashKey.getState(state)?.from;
    if (from == null) return;
    rememberPick(choice);
    this.view.dispatch(state.tr.delete(from, state.selection.head).setMeta(slashKey, { close: true } satisfies SlashMeta));
    choiceCommand(choice, this.ctx)(this.view.state, this.view.dispatch, this.view);
    this.view.focus();
  }

  private close(): void {
    this.view.dispatch(this.view.state.tr.setMeta(slashKey, { close: true } satisfies SlashMeta));
  }

  private onPopoverClosed(): void {
    // Closed from outside, e.g. by a click elsewhere: close the menu state too.
    if (!this.popover) return;
    this.popover = null;
    this.query = null;
    if (slashQuery(this.view.state) !== null) this.close();
  }

  private hide(): void {
    const popover = this.popover;
    this.popover = null;
    this.query = null;
    popover?.close();
  }
}

export const slashMenu = $prose((ctx) => {
  /** The menu of each page the editor shows, one after another. */
  const menus = new WeakMap<EditorView, SlashMenuView>();
  return new Plugin<SlashState>({
    key: slashKey,
    state: {
      init: () => CLOSED,
      apply: (tr, prev, _old, state) => nextState(tr, prev, state, () => choicesOf(ctx)),
    },
    appendTransaction(trs, old, state) {
      const was = slashKey.getState(old);
      return was?.ours && was.from !== null && slashKey.getState(state)?.from === null ? withoutMark(trs, state, was.from, "/") : null;
    },
    props: {
      handleTextInput(view, from, to, text) {
        if (text !== "/" || !slashAllowed(view.state, from)) return false;
        view.dispatch(view.state.tr.insertText("/", from, to).setMeta(slashKey, { open: from } satisfies SlashMeta));
        return true;
      },
      // DOM keydown runs before every keymap, so Enter picks instead of
      // splitting the block. The browser's own Enter must be stopped too, or
      // it splits the block anyway and ProseMirror replays it as a key press.
      handleDOMEvents: {
        keydown: (view, event) => {
          if (composing(event)) return false;
          const used = menus.get(view)?.handleKey(event) ?? false;
          if (used) event.preventDefault();
          return used;
        },
        // Going elsewhere with the keyboard closes the menu, as a click elsewhere does.
        blur: (view) => {
          whenLeft(view, () => menus.get(view)?.leave());
          return false;
        },
      },
    },
    view: (view) => {
      const menu = new SlashMenuView(ctx, view);
      menus.set(view, menu);
      return { update: () => menu.update(), destroy: () => menu.destroy() };
    },
  });
});
