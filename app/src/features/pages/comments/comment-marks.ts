// A soft line under the words of each open comment. The editor is given the
// comments (their words and what stands around them) and finds each one in its
// text by the exact rules that place them everywhere else (anchor.ts); one
// that is not found has no line, and the page's text is never touched. While
// the person types, the lines move along with their words; the page is searched
// again only once the typing pauses.
//
// Everything about the page is in the editor's state and goes when another
// page is opened in the same editor.

import "./comment-marks.css";

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@milkdown/kit/prose/state";
import type { Mappable } from "@milkdown/kit/prose/transform";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import type { CommentAnchor } from "../../../lib/vault/annotation-types";
import { anchorFor, placeComment, wordsOf } from "../../annotations/anchor";
import { editorText, offsetsOf, positionsOf } from "../../annotations/doc-text";
import { revealPos } from "../editor/sections/api";
import { LOAD_META } from "../editor/sections/key";
import { CommentCounts } from "./comment-counts";

/** An open comment, with the place it was made at. */
export interface Commented {
  id: string;
  anchor: CommentAnchor;
}

/** Where a comment's words are in the document. */
export interface Spot {
  id: string;
  from: number;
  to: number;
}

/** Asked to open the comments `ids`; `from` is the button they were opened with, null for a click on the words. */
export type OpenComments = (ids: string[], from: HTMLElement | null) => void;

/** The id of the words a new comment is being written about. */
export const PICKED = "new";
/** How long the typing rests before the comments are placed again. */
export const REST_MS = 400;

interface MarksState {
  list: readonly Commented[];
  spots: readonly Spot[];
  /** The comments being looked at: their line is drawn stronger. */
  current: readonly string[];
  open: OpenComments | null;
  decorations: DecorationSet;
}

type Change = Partial<Pick<MarksState, "list" | "spots" | "current" | "open">>;

const EMPTY: MarksState = { list: [], spots: [], current: [], open: null, decorations: DecorationSet.empty };

const key = new PluginKey<MarksState>("KASTEN_COMMENT_MARKS");

/** Where each comment's words are now; one without words, or whose words are not found, is left out. */
export function spotsIn(doc: Node, list: readonly Commented[]): Spot[] {
  if (list.length === 0) return [];
  const text = editorText(doc);
  return list.flatMap(({ id, anchor }) => {
    const place = placeComment(anchor, text);
    const at = "range" in place && place.range ? positionsOf(text, place.range) : null;
    return at ? [{ id, ...at }] : [];
  });
}

/** The spots after a change to the text: they move with their words, and go when the words do. */
export function moveSpots(spots: readonly Spot[], mapping: Mappable): Spot[] {
  return spots.flatMap(({ id, from, to }) => {
    const spot = { id, from: mapping.map(from, 1), to: mapping.map(to, -1) };
    return spot.from < spot.to ? [spot] : [];
  });
}

const sameSpots = (a: readonly Spot[], b: readonly Spot[]) => a.length === b.length && a.every((spot, i) => spot.id === b[i]!.id && spot.from === b[i]!.from && spot.to === b[i]!.to);

function decorate(doc: Node, spots: readonly Spot[], current: readonly string[]): DecorationSet {
  if (spots.length === 0) return DecorationSet.empty;
  const line = ({ id, from, to }: Spot) =>
    Decoration.inline(from, to, { class: `kasten-comment-words${current.includes(id) ? " is-current" : ""}` }, { inclusiveStart: false, inclusiveEnd: false });
  return DecorationSet.create(doc, spots.map(line));
}

/** The comments on the words at `pos`. */
const idsAt = (state: EditorState, pos: number): string[] => (key.getState(state)?.spots ?? []).filter((spot) => spot.id !== PICKED && spot.from <= pos && pos <= spot.to).map((spot) => spot.id);

const change = (view: EditorView, next: Change) => view.dispatch(view.state.tr.setMeta(key, next).setMeta("addToHistory", false));

/** Places the comments again once the typing rests, and keeps the counts in the margin. */
function follow(view: EditorView) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const counts = new CommentCounts(view, (ids, button) => key.getState(view.state)?.open?.(ids, button));
  const again = () => {
    if (view.isDestroyed) return;
    // An input method's text is not disturbed while it is composed.
    if (view.composing) return void (timer = setTimeout(again, REST_MS));
    const { list, spots } = key.getState(view.state)!;
    const found = [...spotsIn(view.state.doc, list), ...spots.filter((spot) => spot.id === PICKED)];
    if (!sameSpots(found, spots)) change(view, { spots: found });
  };
  return {
    update(_: EditorView, before: EditorState) {
      const now = key.getState(view.state)!;
      const typed = before.doc !== view.state.doc;
      if (typed) {
        clearTimeout(timer);
        if (now.list.length > 0) timer = setTimeout(again, REST_MS);
      }
      // Neither typed nor moved in: something else was drawn (an agent's name in the same margin).
      const drawn = !typed && before.selection.eq(view.state.selection);
      if (typed || drawn || now.spots !== key.getState(before)?.spots) counts.show(now.spots.filter((spot) => spot.id !== PICKED));
    },
    destroy() {
      clearTimeout(timer);
      counts.destroy();
    },
  };
}

export const commentMarks = $prose(
  () =>
    new Plugin<MarksState>({
      key,
      state: {
        init: () => EMPTY,
        apply(tr, value, _old, state) {
          // Another page in this editor: its comments come with the next `show`.
          if (tr.getMeta(LOAD_META) === true) return EMPTY;
          const asked = tr.getMeta(key) as Change | undefined;
          if (!asked && (!tr.docChanged || value.spots.length === 0)) return value;
          const next = { ...value, ...asked };
          if (!asked?.spots) next.spots = asked?.list ? [...spotsIn(state.doc, next.list), ...moveSpots(value.spots, tr.mapping).filter((spot) => spot.id === PICKED)] : moveSpots(value.spots, tr.mapping);
          return { ...next, decorations: decorate(state.doc, next.spots, next.current) };
        },
      },
      props: {
        decorations: (state) => key.getState(state)?.decorations,
        // A click, not a drag: ProseMirror tells them apart. The caret still goes where it was clicked.
        handleClick(view, pos, event) {
          const target = event.target instanceof Element ? event.target : null;
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
          if (!target?.closest(".kasten-comment-words") || target.closest("a, button")) return false;
          if (view.dom.ownerDocument.getSelection()?.isCollapsed === false) return false;
          const ids = idsAt(view.state, pos);
          if (ids.length > 0) key.getState(view.state)?.open?.(ids, null);
          return false;
        },
      },
      view: follow,
    }),
);

/** A place on the screen, and where the page's text ends beside it. */
export interface WordsBox {
  top: number;
  bottom: number;
  left: number;
  edge: number;
}

/** What the page can ask of the comments in its text. */
export interface CommentMarks {
  readonly dom: HTMLElement;
  /** Draws a line under these comments' words, and no others'; `open` is asked to open them. */
  show(list: readonly Commented[], open: OpenComments): void;
  /** Draws these stronger; the words picked for a new comment are let go unless they are among them. */
  look(ids: readonly string[]): void;
  /** Takes the words selected, or those of the block the caret is in, for a new comment (`PICKED`), at most `most` characters; null when there are none. */
  pick(most: number): CommentAnchor | null;
  /** Goes to the words after (1) or before (-1) the caret, or those of `open`, round the page's end; gives the comments on them, or null when there are none. */
  go(step: 1 | -1, open: readonly string[]): string[] | null;
  /** Where the words of the first of these are on the screen, or null when they are not shown. */
  box(ids: readonly string[]): WordsBox | null;
}

export function commentMarksOf(view: () => EditorView): CommentMarks {
  const spots = () => key.getState(view().state)?.spots ?? [];
  return {
    get dom() {
      return view().dom;
    },
    show(list, open) {
      const now = key.getState(view().state);
      // A page without comments costs nothing.
      if (now && (now.list.length > 0 || list.length > 0)) change(view(), { list, open });
    },
    look(ids) {
      const now = key.getState(view().state);
      if (!now) return;
      const left = now.spots.filter((spot) => spot.id !== PICKED || ids.includes(PICKED));
      if (left.length !== now.spots.length || ids.join() !== now.current.join()) change(view(), { current: ids, spots: left });
    },
    pick(most) {
      const { state } = view();
      const { from, to, empty, $from, $head } = state.selection;
      const text = editorText(state.doc);
      const wordsIn = (start: number, end: number) => {
        const range = offsetsOf(text, start, end);
        return wordsOf(text.full, range.from, range.to, most);
      };
      // A double click past the end of a line picks the line break and no words: the block is meant, as with the caret alone.
      const $block = empty ? $head : $from;
      const words = (empty ? null : wordsIn(from, to)) ?? wordsIn($block.start(), $block.end());
      const at = words && positionsOf(text, words);
      if (!words || !at) return null;
      const tr = state.tr.setMeta(key, { spots: [...spots().filter((spot) => spot.id !== PICKED), { id: PICKED, ...at }], current: [PICKED] } satisfies Change);
      // The line shows the words from here on; the selection, and the bar over it, go.
      if (!empty) tr.setSelection(TextSelection.near(state.doc.resolve(to), -1));
      view().dispatch(tr.setMeta("addToHistory", false));
      return anchorFor(text, { words });
    },
    go(step, open) {
      const all = spots()
        .filter((spot) => spot.id !== PICKED)
        .sort((a, b) => a.from - b.from);
      if (all.length === 0) return null;
      const here = all.find((spot) => open.includes(spot.id));
      const { head } = view().state.selection;
      const next = step === 1 ? (all.find((spot) => (here ? spot.from > here.from : spot.from >= head)) ?? all[0]!) : (all.findLast((spot) => (here ? spot.from < here.from : spot.to < head)) ?? all.at(-1)!);
      revealPos(view(), next.from);
      view().dispatch(view().state.tr.setSelection(TextSelection.near(view().state.doc.resolve(next.to), -1)).scrollIntoView());
      return all.filter((spot) => spot.from === next.from).map((spot) => spot.id);
    },
    box(ids) {
      const spot = spots().find((one) => ids.includes(one.id));
      if (!spot) return null;
      try {
        const start = view().coordsAtPos(spot.from, 1);
        const end = view().coordsAtPos(spot.to, -1);
        if (start.bottom === start.top) return null;
        return { top: start.top, bottom: end.bottom, left: start.left, edge: view().dom.getBoundingClientRect().right };
      } catch {
        // Nothing is laid out here (a page that is not drawn).
        return null;
      }
    },
  };
}
