// What the page around the editor can ask of it: where to put the caret, which
// section to show, how to find a word. The editor gives it to the page once
// it is ready.

import type { Ctx } from "@milkdown/kit/ctx";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { Selection, TextSelection, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { scrollMotion } from "../../../lib/motion";
import { locate, sectionAtOffset, wordsOf, type Range, type Words } from "../../annotations/anchor";
import { editorText, offsetsOf, positionsOf, type EditorText } from "../../annotations/doc-text";
import { setPainted, type Painted } from "../../annotations/paint";
import { findNamed } from "./blocks/block-names";
import { commentMarksOf, type CommentMarks } from "../comments/comment-marks";
import type { Clip } from "../page/title-paste";
import { findMatches, goToWords, reveal, setQuery } from "./find/find";
import { matchNear } from "./find/near";
import { focusAt, focusEnd, focusStart } from "./menus/focus";
import { foldAll, jumpToSection, listSections, revealPos, type SectionInfo } from "./sections/api";
import { outlineOf, wordsOfPage, type OutlineItem } from "./page-outline";
import { pasteAtStart } from "./paste-start";
import { insertPagesView, type NewPagesView } from "./pages-view/ops";
import { historyOf, type PageHistory } from "./page-history";
import type { Writer } from "./take-in-motion";
import { moveSection } from "./sections/reorder";
import { talkEditorOf, type TalkEditor } from "./talk/api";

export interface PageEditorHandle {
  /** Puts the caret at the start of the page; to `write` there, as after Enter in the title, always on a line of text: one is
   * added above an embed, a picture and the like, and left out of the file until something is typed in it. */
  focusStart(write?: boolean): void;
  /** Puts the caret in an empty paragraph at the end, as a click below the
   * last block does: one is added when the page ends in something else, and
   * left out of the file until something is typed in it. */
  focusEnd(): void;
  /** Puts the caret where a click at these screen coordinates points: the
   * margins count as the page's column, and below the last block is the end. */
  focusAt(x: number, y: number): void;
  /** Pastes `clip` above what the page has, and puts the caret after it. */
  pasteAtStart(clip: Clip): void;
  /** Where the caret is, or was last; null when nobody has put it in the page yet. */
  caret(): number | null;
  /** The heading the caret is under; null when there is none, or nobody has put the caret in the page yet. */
  heading(): string | null;
  /** The words of the line the caret is in, or of the last line with words before it; null when nobody has put the caret in the page yet. */
  line(): string | null;
  /** Whether the text has the focus now. */
  focused(): boolean;
  /** Puts the caret back near `pos` when the page comes back, without
   * scrolling; with `focus`, the text has the focus again too. */
  placeCaret(pos: number, focus: boolean): void;
  /** Scrolls to the heading with this text (the `nth` such heading, from 1;
   * the first by default) and puts the caret in it, unfolding the section it
   * is in; false when the page has none. With `smooth` it moves there, unless
   * motion is off. */
  showHeading(text: string, nth?: number, smooth?: boolean): boolean;
  /** The same for the block called `name` (`^name` in the file). */
  showBlock(name: string): boolean;
  /** The page's headings (levels 1 to 3), from the document: the outline. */
  outline(): OutlineItem[];
  /** The page's own words, one block to a line, for the counts. */
  pageWords(): string;
  /** Goes to the first of `queries` the page holds and lights it for a
   * moment, with the caret after it. `near` is the sentence to begin in.
   * `quiet` only marks every place, until the next search, and leaves the
   * focus where it is; `bar` goes on in the find bar, for a person who is
   * finding already. */
  find(queries: readonly string[], how?: { near?: string; quiet?: boolean; bar?: boolean }): void;
  /** The page's sections, cut at its dividers: each with its title, where it
   * is, and whether it is folded. A page with no divider is one section. */
  sections(): SectionInfo[];
  /** Folds or unfolds every section; returns how many there are to fold, 0
   * when the page has no divider. */
  foldAll(folded: boolean): number;
  /** Scrolls to section `index` (from 0) and puts the caret at its start. */
  showSection(index: number): boolean;
  /** Moves section `from` so that it is section `to`, as one step of the page's history. */
  moveSection(from: number, to: number): boolean;
  /** Puts a view of pages in the page, as one step of its undo; false when the page cannot be written in. */
  insertView(request: NewPagesView): boolean;
  /** The page's own undo, for Ctrl+Z while the text does not have the focus. */
  history: PageHistory;
  /** Shows `body`, the page's text as it is now elsewhere, by changing only what differs: the caret, the page's undo and the keys
   * being pressed stay with the text. It is not handed to `onChange`. False when it cannot now (a large paste is going in). */
  show(body: string): boolean;
  /** The same while somebody looks at it: what is new fades in, what moved glides, and nothing in view jumps. `by` says who wrote
   * it, once that is known. */
  takeIn(body: string, by: Promise<Writer | null>): boolean;
  /** The block the caret is in, as a stretch of the page's text; null in an empty line. */
  caretBlock(): { from: number; to: number } | null;
  /** The elements that show the blocks at these places of the page's text. */
  blocksAt(offsets: readonly number[]): HTMLElement[];
  /** The editor itself, for what is drawn over the page and loads only then (changes/draw.ts). */
  inside(): { view: EditorView; ctx: Ctx };
  /** Hands the latest typing to `onChange` now. Changes reach it after a
   * 200 ms pause otherwise, and the pause is dropped with the editor. */
  flush(): void;
  /** The page's Markdown as it reads now, quickly: to draw from, never to save. */
  words(): string;
  /** The page's words as plain text, cut into its sections: what comments
   * and highlights are placed in. */
  annotationText(): EditorText;
  /** The words selected, at most `most` characters of them, with what stands
   * around them and the text they are in; null when nothing is selected. */
  selectedWords(most: number): { words: Words; text: EditorText } | null;
  /** The section (from 0) that the selection's head is in, wherever focus is
   * now: the place a comment is attached to when no words are selected. */
  caretSection(): number;
  /** Selects the words `quote`, found at `range` of the page's text or, when
   * the page has changed, where they are the only match; scrolls to them. False
   * when they are not found. */
  showWords(range: Range, quote: string): boolean;
  /** Paints highlights over the page's words, all of them at once; none clears. */
  paint(list: readonly Painted[]): void;
  /** The page as a talk: where the caret is in its sections, and what is chosen for their slides. */
  talk(): TalkEditor;
  /** The lines under the words that open comments are about. */
  comments: CommentMarks;
}

/** The most of a line that is kept to know it by. */
const MOST_LINE = 200;

/** Where the `nth` heading (from 1) reading `text` starts, ignoring case, if there is one. */
export function headingAt(doc: ProseNode, text: string, nth = 1): number | null {
  const wanted = text.trim().toLowerCase();
  let seen = 0;
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.type.name === "heading" && node.textContent.trim().toLowerCase() === wanted && ++seen === nth) found = pos;
    return node.isBlock && !node.isTextblock;
  });
  return found;
}

/** Which heading of its text (from 1) the heading at `pos` is, counting from the top of the page. */
export function headingNumber(doc: ProseNode, pos: number): number {
  const node = doc.nodeAt(pos);
  const wanted = node?.textContent.trim().toLowerCase() ?? "";
  let seen = 0;
  doc.descendants((child, at) => {
    if (at > pos) return false;
    if (child.type.name === "heading" && child.textContent.trim().toLowerCase() === wanted) seen += 1;
    return child.isBlock && !child.isTextblock;
  });
  return Math.max(1, seen);
}

/** What the page's own side of the handle does. */
export interface PageWays extends Pick<PageEditorHandle, "takeIn" | "caretBlock" | "blocksAt"> {
  ctx: Ctx;
  flush(): void;
  words(): string;
  show(body: string): boolean;
  openFind(query: string): void;
}

/** The handle of the page shown in `view`: of that view and no other, for its editor goes on to other pages. */
export function handleFor(view: EditorView, { ctx, openFind, ...ways }: PageWays): PageEditorHandle {
  /** The caret was put in the page: by a click or a key in the text, or put back. */
  let put = false;
  view.dom.addEventListener("focus", () => (put = true));
  /** Selects, and once more in the next frame: a list item the kit has just drawn puts back then the selection it was drawn with,
   * which is the end of the page while the page opens. */
  const select = (wanted: (state: EditorState) => Selection) => {
    const now = view;
    const set = () => now.dispatch(now.state.tr.setSelection(wanted(now.state)));
    set();
    const { doc } = now.state;
    requestAnimationFrame(() => {
      if (!now.isDestroyed && now.state.doc === doc && !now.state.selection.eq(wanted(now.state))) set();
    });
  };
  return {
    focusStart: (write) => focusStart(view, write),
    focusEnd: () => focusEnd(view),
    focusAt: (x, y) => focusAt(view, x, y),
    pasteAtStart: (clip) => pasteAtStart(view, clip),
    caret: () => (put ? view.state.selection.head : null),
    heading: () => {
      const { doc, selection } = view.state;
      let over: string | null = null;
      if (put) doc.forEach((node, at) => void (node.type.name === "heading" && at < selection.head && (over = node.textContent.trim() || null)));
      return over;
    },
    line: () => {
      if (!put) return null;
      const { doc, selection } = view.state;
      let last: string | null = null;
      doc.nodesBetween(0, Math.min(selection.head, doc.content.size), (node) => {
        if (node.isTextblock) last = node.textContent.trim().slice(0, MOST_LINE) || last;
        return !node.isTextblock;
      });
      return last;
    },
    focused: () => view.hasFocus(),
    placeCaret: (pos, focus) => {
      const { state } = view;
      const at = Math.max(0, Math.min(pos, state.doc.content.size));
      revealPos(view, at);
      select((now) => TextSelection.near(now.doc.resolve(at)));
      put = true;
      // The editor's own focus does not scroll: the reader's place is put back by the page, not moved to the caret.
      if (focus) view.focus();
    },
    showHeading: (text, nth, smooth = false) => {
      const at = headingAt(view.state.doc, text, nth);
      if (at === null) return false;
      reveal(view, at + 1);
      select((now) => TextSelection.near(now.doc.resolve(at + 1)));
      (view.nodeDOM(at) as HTMLElement | null)?.scrollIntoView?.({ behavior: smooth ? scrollMotion() : "auto", block: "start" });
      view.focus();
      return true;
    },
    showBlock: (name) => {
      const at = findNamed(view.state.doc, name);
      if (at === null) return false;
      revealPos(view, at);
      select((now) => TextSelection.near(now.doc.resolve(Math.min(at + 1, now.doc.content.size))));
      (view.nodeDOM(at) as HTMLElement | null)?.scrollIntoView?.({ block: "start" });
      view.focus();
      return true;
    },
    outline: () => outlineOf(view.state.doc),
    pageWords: () => wordsOfPage(view.state.doc),
    find: (queries, { near, quiet, bar } = {}) => {
      const { state } = view;
      const spot = near ? matchNear(state.doc, queries, near) : null;
      const query = spot?.query ?? queries.find((q) => findMatches(state.doc, q).length > 0);
      // Looking starts from the caret, so it is put at the words first.
      if (spot) view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, spot.from)));
      if (quiet) setQuery(view, query ?? "");
      else if (query && bar) openFind(query);
      else if (query) goToWords(view, query);
    },
    sections: () => listSections(view.state),
    foldAll: (folded) => foldAll(view, folded),
    showSection: (index) => jumpToSection(view, index),
    moveSection: (from, to) => moveSection(view, from, to),
    insertView: (request) => insertPagesView(view, request),
    history: historyOf(view),
    ...ways,
    inside: () => ({ view, ctx }),
    annotationText: () => editorText(view.state.doc),
    selectedWords: (most) => {
      const { from, to, empty } = view.state.selection;
      if (empty) return null;
      const text = editorText(view.state.doc);
      const covered = offsetsOf(text, from, to);
      const words = wordsOf(text.full, covered.from, covered.to, most);
      return words && { words, text };
    },
    caretSection: () => {
      const text = editorText(view.state.doc);
      const { head } = view.state.selection;
      return sectionAtOffset(text, offsetsOf(text, head, head).from);
    },
    showWords: (range, quote) => {
      const text = editorText(view.state.doc);
      const found = text.full.slice(range.from, range.to) === quote ? range : locate(text.full, quote);
      const at = found && positionsOf(text, found);
      if (!at) return false;
      reveal(view, at.from);
      const { state } = view;
      view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at.from, at.to)).scrollIntoView());
      view.focus();
      return true;
    },
    paint: (list) => setPainted(view, list),
    talk: () => talkEditorOf(view.dom)!,
    comments: commentMarksOf(() => view),
  };
}
