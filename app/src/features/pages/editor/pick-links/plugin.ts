// Picking the links to pages that stand on lines of their own, to do something
// with all of them at once. A small checkbox takes the icon's place once the
// pointer rests on the link, and on a selected block; once one is ticked, a click on any such
// link ticks it, Shift+click a run, and Escape lets go. Several blocks selected
// with nothing but such links in them count as picked too.
//
// What is picked is the editor's own state, moved along as the page is edited.
// It is never in the document, so nothing of it reaches the file or the undo.
// The bar for the picked ones (PickedLinks.tsx) loads with the first pick.

import "./pick-links.css";

import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { REST_MS } from "../../../../lib/motion";
import { usePrefs } from "../../../workspace/prefs";
import { findLink, foundPage, isFileTarget, linksOf, parseWikiTarget } from "../links";
import { pressGutter } from "../menus/gutter";
import { composing } from "../ui/ime";
import { TICKABLE } from "./tickable";
import { lineAt, linesOfSelection, pickLines, type PickLine } from "./lines";

interface Picks {
  /** Where the ticked links are. */
  ticked: readonly number[];
  /** The link ticked last, which Shift+click runs from. */
  anchor: number | null;
  /** What the ticks look like, and that every such link can be ticked now. */
  marks: DecorationSet;
}

const NONE: Picks = { ticked: [], anchor: null, marks: DecorationSet.empty };
const key = new PluginKey<Picks>("KASTEN_PICK_LINKS");

type Change = Pick<Picks, "ticked" | "anchor">;

/** The page `line` links to, by its path; null for a file, for no page yet, and for a title several pages share. */
export function pageOf(ctx: Ctx, line: PickLine): string | null {
  const { title } = parseWikiTarget(line.value);
  if (!title || isFileTarget(title)) return null;
  return foundPage(findLink(linksOf(ctx), title))?.path ?? null;
}

function marksOf(ctx: Ctx, doc: Node, ticked: readonly number[]): DecorationSet {
  const on = new Set(ticked);
  const lines = pickLines(doc).filter((line) => on.has(line.pos) || pageOf(ctx, line) !== null);
  return DecorationSet.create(
    doc,
    lines.map(({ pos }) => Decoration.node(pos, pos + 1, { "aria-checked": String(on.has(pos)) }, TICKABLE)),
  );
}

function next(ctx: Ctx, tr: Transaction, was: Picks): Picks {
  const change = tr.getMeta(key) as Change | undefined;
  if (!change && (!tr.docChanged || was.ticked.length === 0)) return was;
  const to = change ?? {
    ticked: was.ticked.flatMap((pos) => {
      const moved = tr.mapping.mapResult(pos, 1);
      return !moved.deletedAfter && lineAt(tr.doc, moved.pos) ? [moved.pos] : [];
    }),
    anchor: was.anchor === null ? null : tr.mapping.map(was.anchor),
  };
  return to.ticked.length === 0 ? NONE : { ...to, marks: marksOf(ctx, tr.doc, to.ticked) };
}

const tickedIn = (state: EditorState): readonly number[] => key.getState(state)?.ticked ?? [];

/** The links picked now, from top to bottom: the ticked ones and those of a selection that holds nothing else. */
export function pickedLines(state: EditorState): PickLine[] {
  const found = new Map<number, PickLine>();
  for (const pos of tickedIn(state)) {
    const line = lineAt(state.doc, pos);
    if (line) found.set(pos, line);
  }
  for (const line of linesOfSelection(state.selection) ?? []) found.set(line.pos, line);
  return [...found.values()].sort((a, b) => a.pos - b.pos);
}

function tick(view: EditorView, ticked: Iterable<number>, anchor: number | null): void {
  const { state } = view;
  const tr = state.tr.setMeta(key, { ticked: [...new Set(ticked)].sort((a, b) => a - b), anchor } satisfies Change);
  // The blocks selected are ticked by now, or let go of: one way of picking shows at a time.
  if (linesOfSelection(state.selection)) tr.setSelection(TextSelection.near(state.selection.$head, -1));
  view.dispatch(tr);
}

/** Ticks the link at `pos` or lets go of it; `run` ticks all from the one ticked last to it. */
function toggle(ctx: Ctx, view: EditorView, pos: number, run: boolean): void {
  const now = pickedLines(view.state).map((line) => line.pos);
  const anchor = key.getState(view.state)!.anchor ?? now[0] ?? pos;
  if (run) {
    const [low, high] = anchor < pos ? [anchor, pos] : [pos, anchor];
    const between = pickLines(view.state.doc).filter((line) => line.pos >= low && line.pos <= high && pageOf(ctx, line) !== null);
    return tick(view, [...now, ...between.map((line) => line.pos)], anchor);
  }
  tick(view, now.includes(pos) ? now.filter((at) => at !== pos) : [...now, pos], pos);
}

/** Ticks these links and no others. */
export const tickOnly = (view: EditorView, lines: readonly PickLine[]): void => tick(view, lines.map((line) => line.pos), null);

/** Lets go of everything picked. */
export function letGo(view: EditorView): void {
  if (!view.isDestroyed && pickedLines(view.state).length > 0) tick(view, [], null);
}

/** Who wants to hear of the picks of each editor: the bar beside it. */
const watchers = new WeakMap<EditorView, Set<() => void>>();

/** Calls `then` when what is picked may have changed; returns how to stop. */
export function watchPicks(view: EditorView, then: () => void): () => void {
  const all = watchers.get(view) ?? new Set();
  watchers.set(view, all.add(then));
  return () => void all.delete(then);
}

/** Asks the bar for everything that can be done with the picked ones (Ctrl+K), or for "Put in a view". */
type Ask = (what: "all" | "view", lines: readonly PickLine[]) => void;
const askers = new WeakMap<EditorView, Ask>();
export const onPickAsk = (view: EditorView, ask: Ask | null): void => void (ask ? askers.set(view, ask) : askers.delete(view));

/** What "Put in a view" in the block menu acts on: the block at `pos` or those selected, when they are links to pages and nothing else. Null offers nothing. */
export function viewFromBlocks(view: EditorView, pos: number, several: boolean): (() => void) | null {
  const ask = askers.get(view);
  const block = view.state.doc.nodeAt(pos);
  if (!ask || !block) return null;
  const lines = several ? linesOfSelection(view.state.selection) : [lineAt(view.state.doc, pos + (block.type.name === "list_item" ? 2 : 1))].filter((line) => line !== null);
  return lines && lines.length > 0 ? () => ask("view", lines) : null;
}

class PickLinks {
  /** The link that shows its box, for the pointer that rests on it. */
  private hovered: HTMLElement | null = null;
  private over: HTMLElement | null = null;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private press: (() => void) | null = null;
  /** The press on a link waits for the button to come up: it may be a drag over several. */
  private held = false;
  private passing = false;

  constructor(
    private readonly ctx: Ctx,
    private readonly view: EditorView,
  ) {
    // Before the link's own listeners, which open its page.
    view.dom.addEventListener("pointerdown", this.onPointer, true);
    view.dom.addEventListener("mousedown", this.onDown, true);
    view.dom.addEventListener("mouseover", this.onOver);
    view.dom.addEventListener("mouseleave", this.onLeave);
  }

  update(view: EditorView, before: EditorState): void {
    if (view.state.doc !== before.doc) this.offer(null);
    if (view.state.doc === before.doc && view.state.selection === before.selection && key.getState(view.state) === key.getState(before)) return;
    for (const then of watchers.get(view) ?? []) then();
  }

  destroy(): void {
    clearTimeout(this.rest);
    this.press?.();
    const { dom } = this.view;
    dom.removeEventListener("pointerdown", this.onPointer, true);
    dom.removeEventListener("mousedown", this.onDown, true);
    dom.removeEventListener("mouseover", this.onOver);
    dom.removeEventListener("mouseleave", this.onLeave);
  }

  /** The link under the pointer that can be picked, and where it is. */
  private at(target: EventTarget | null): { el: HTMLElement; pos: number } | null {
    const el = target instanceof Element ? target.closest<HTMLElement>(".kasten-mention") : null;
    if (!el || !this.view.dom.contains(el)) return null;
    const line = lineAt(this.view.state.doc, this.view.posAtDOM(el, 0));
    return line && pageOf(this.ctx, line) !== null ? { el, pos: line.pos } : null;
  }

  private offer(el: HTMLElement | null): void {
    clearTimeout(this.rest);
    if (this.hovered === el) return;
    this.hovered?.removeAttribute("data-pick");
    el?.setAttribute("data-pick", "");
    this.hovered = el;
  }

  private readonly onOver = (event: MouseEvent) => {
    if (event.buttons !== 0) return;
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>(".kasten-mention") : null;
    if (el === this.over) return;
    this.over = el;
    this.offer(null);
    if (el) this.rest = setTimeout(() => this.offer(this.at(el)?.el ?? null), REST_MS);
  };
  private readonly onLeave = () => {
    this.over = null;
    this.offer(null);
  };

  private picks(event: MouseEvent): { pos: number } | null {
    if (this.passing || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey) return null;
    const picking = pickedLines(this.view.state).length > 0;
    const icon = event.target instanceof Element ? event.target.closest(".kasten-mention-icon") : null;
    // A press before the box shows is the link's own.
    const box = icon !== null && (this.hovered?.contains(icon) || icon.closest(".ProseMirror-selectednode") !== null);
    if (!picking && (!box || event.shiftKey)) return null;
    return this.at(event.target);
  }

  private readonly onPointer = (event: PointerEvent) => {
    this.held = false;
    // A finger scrolls with the same press.
    if (event.pointerType !== "mouse" || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || this.picks(event)) return;
    const link = this.at(event.target);
    if (!link) return;
    this.held = true;
    this.press?.();
    this.press = pressGutter(this.view, event, () => this.follow(link.el));
  };

  /** Hands the press on to the link itself, as if nothing had waited. */
  private follow(el: HTMLElement): void {
    this.passing = true;
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    this.passing = false;
  }

  private readonly onDown = (event: MouseEvent) => {
    if (this.passing) return;
    const pick = this.picks(event);
    if (!pick && !this.held) return;
    this.held = false;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!pick) return;
    // Escape and the other keys are the page's from here.
    this.view.focus();
    toggle(this.ctx, this.view, pick.pos, event.shiftKey);
  };
}

/** The keys while links are picked, or one is the block selected: true when it was one of them. */
function onKey(ctx: Ctx, view: EditorView, event: KeyboardEvent): boolean {
  if (composing(event)) return false;
  const { state } = view;
  const mod = event.ctrlKey || event.metaKey;
  const plain = !mod && !event.altKey && !event.shiftKey;
  if (event.key === "Escape" && plain && tickedIn(state).length > 0) {
    tick(view, [], null);
    return true;
  }
  const picked = pickedLines(state);
  if (picked.length > 0 && mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
    askers.get(view)?.("all", picked);
    return askers.has(view);
  }
  const { selection } = state;
  if (!(selection instanceof NodeSelection)) return false;
  const letter = plain && event.key.toLowerCase() === "x" && usePrefs.getState().singleKeys;
  if (!letter && !(mod && !event.altKey && event.key === " ")) return false;
  const line = lineAt(state.doc, selection.from + (selection.node.type.name === "list_item" ? 2 : 1));
  if (!line || pageOf(ctx, line) === null) return false;
  toggle(ctx, view, line.pos, false);
  return true;
}

export const pickLinks = $prose(
  (ctx) =>
    new Plugin<Picks>({
      key,
      state: { init: () => NONE, apply: (tr, was) => next(ctx, tr, was) },
      props: {
        decorations: (state) => key.getState(state)?.marks,
        attributes: (state): Record<string, string> => (tickedIn(state).length > 0 ? { "data-picking": "" } : {}),
        handleDOMEvents: {
          keydown(view, event) {
            const used = onKey(ctx, view, event);
            if (used) event.preventDefault();
            return used;
          },
        },
      },
      view: (view) => new PickLinks(ctx, view),
    }),
);
