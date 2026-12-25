// Find and replace in a page: every place the text occurs is marked, one
// is the current, and replacing goes through one transaction, so Mod+Z
// undoes a whole "Replace all". Matching never runs across a block's end or
// an inline node such as a page link; it ignores case and finds the text
// inside words unless "Match case" and "Whole word" say otherwise.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { openToggleAt } from "../blocks/folds";
import { isTitle } from "../blocks/titles";
import { revealPos } from "../sections/api";

export interface FindOptions {
  /** Capitals must agree. */
  matchCase: boolean;
  /** No letter, digit or underscore beside the match. */
  wholeWord: boolean;
}

export const NO_OPTIONS: FindOptions = { matchCase: false, wholeWord: false };

export interface Match {
  from: number;
  to: number;
}

interface FindState {
  query: string;
  options: FindOptions;
  /** Which match is the current one. */
  index: number;
  matches: Match[];
  decorations: DecorationSet;
}

/** Stands for an inline node that is not text, so no match spans it. */
const OBJECT = "￼";

const WORD_BEFORE = /[\p{L}\p{N}_]$/u;
const WORD_AFTER = /^[\p{L}\p{N}_]/u;

/** Where `query` occurs in `doc`, in the order it stands. */
export function findMatches(doc: Node, query: string, options: Partial<FindOptions> = {}): Match[] {
  const { matchCase = false, wholeWord = false } = options;
  const needle = matchCase ? query : query.toLowerCase();
  if (!needle) return [];
  const found: Match[] = [];
  /** Where the needle stands in `text`, as [start, end) pairs. */
  const occurrences = (text: string): [number, number][] => {
    const hay = matchCase ? text : text.toLowerCase();
    // Lower-casing can change a string's length; then positions are unsure.
    if (hay.length !== text.length) return [];
    const out: [number, number][] = [];
    for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
      const end = i + needle.length;
      if (wholeWord && (WORD_BEFORE.test(text.slice(Math.max(0, i - 2), i)) || WORD_AFTER.test(text.slice(end, end + 2)))) continue;
      out.push([i, end]);
    }
    return out;
  };
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // The block's text, and where in the document each of its characters is.
    let text = "";
    const at: number[] = [];
    node.forEach((child, offset) => {
      const start = pos + 1 + offset;
      const piece = child.isText ? child.text! : OBJECT;
      for (let i = 0; i < piece.length; i++) at.push(start + (child.isText ? i : 0));
      text += piece;
    });
    for (const [start, end] of occurrences(text)) found.push({ from: at[start]!, to: at[end - 1]! + 1 });
    return false;
  });
  return found;
}

const key = new PluginKey<FindState>("KASTEN_FIND");

type Meta = { query?: string; index?: number; options?: FindOptions; matches?: Match[] };

function decorate(doc: Node, matches: Match[], index: number): DecorationSet {
  if (matches.length === 0) return DecorationSet.empty;
  return DecorationSet.create(
    doc,
    matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === index ? "kasten-find-match is-current" : "kasten-find-match" })),
  );
}

const EMPTY: FindState = { query: "", options: NO_OPTIONS, index: 0, matches: [], decorations: DecorationSet.empty };

export const findPlugin = $prose(
  () =>
    new Plugin<FindState>({
      key,
      state: {
        init: () => EMPTY,
        apply(tr, old) {
          const meta = tr.getMeta(key) as Meta | undefined;
          if (!meta && (!tr.docChanged || !old.query)) return old;
          const query = meta?.query ?? old.query;
          const options = meta?.options ?? old.options;
          if (!query) return { ...EMPTY, options };
          // The caller that already looked for the matches in this very document hands them on.
          const matches = meta?.matches ?? findMatches(tr.doc, query, options);
          const wanted = meta?.index ?? (meta?.query !== undefined ? 0 : old.index);
          const index = matches.length === 0 ? 0 : Math.min(Math.max(wanted, 0), matches.length - 1);
          return { query, options, index, matches, decorations: decorate(tr.doc, matches, index) };
        },
      },
      props: {
        decorations: (state) => key.getState(state)?.decorations,
      },
      view: (view) => ({ update: () => listeners.get(view)?.forEach((listener) => listener()) }),
    }),
);

const listeners = new WeakMap<EditorView, Set<() => void>>();

/** Calls `listener` after every change to the editor, until the returned
 * function is called: the find bar's count follows typing. */
export function onFindChange(view: EditorView, listener: () => void): () => void {
  const set = listeners.get(view) ?? new Set();
  listeners.set(view, set);
  set.add(listener);
  return () => void set.delete(listener);
}

export const findState = (state: EditorState): FindState => key.getState(state) ?? EMPTY;

/** Opens what hides `match`: the toggles around it and the folded section it is in. */
function reveal(view: EditorView, match: Match): void {
  const $pos = view.state.doc.resolve(match.from);
  // A match in a block's own title shows without opening it.
  for (let depth = $pos.depth - (isTitle($pos.parent) ? 2 : 1); depth > 0; depth--) openToggleAt($pos.before(depth), view);
  revealPos(view, match.from);
}

/** How long what stands above a match may still grow after the page opened. */
const SETTLE_MS = 400;

/** Brings the current match into the middle when it is out of sight. The editor scrolls to its selection only while it
 * has the focus, and here the find bar or a list of results has it. */
function bringIntoSight(view: EditorView): void {
  const el = view.isDestroyed ? null : view.dom.querySelector(".kasten-find-match.is-current");
  if (!el) return;
  const box = el.closest(".kasten-page-main")?.getBoundingClientRect();
  const at = el.getBoundingClientRect();
  if (!box || at.top < box.top || at.bottom > box.bottom) el.scrollIntoView?.({ block: box ? "center" : "nearest" });
}

/** Dispatches `tr`, then shows the current match: opens what hides it, selects
 * it and scrolls to it, without taking focus. Opening comes before the
 * selection, or a folded section's guard would move the caret out of it. */
function show(view: EditorView, tr: Transaction): void {
  view.dispatch(tr);
  const { matches, index } = findState(view.state);
  const match = matches[index];
  if (!match) return;
  reveal(view, match);
  const { state } = view;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, match.from, match.to)).scrollIntoView());
  bringIntoSight(view);
  // Once more when a page that is just opening has settled, unless another match is shown by then.
  const shown = findState(view.state);
  setTimeout(() => !view.isDestroyed && findState(view.state) === shown && bringIntoSight(view), SETTLE_MS);
}

/** Looks for `query`, from the match nearest the caret. */
export function setQuery(view: EditorView, query: string): void {
  const from = view.state.selection.from;
  const matches = findMatches(view.state.doc, query, findState(view.state).options);
  const index = Math.max(0, matches.findIndex((m) => m.to >= from));
  show(view, view.state.tr.setMeta(key, { query, index, matches }));
}

/** Changes what counts as a match (case, whole words), keeping the query. */
export function setOptions(view: EditorView, options: FindOptions): void {
  const { query } = findState(view.state);
  const from = view.state.selection.from;
  const matches = findMatches(view.state.doc, query, options);
  const index = Math.max(0, matches.findIndex((m) => m.to >= from));
  show(view, view.state.tr.setMeta(key, { options, index, matches }));
}

/** Moves to the next match, or back with -1, going round at the ends. */
export function step(view: EditorView, by: 1 | -1): void {
  const { matches, index } = findState(view.state);
  if (matches.length === 0) return;
  const next = (index + by + matches.length) % matches.length;
  show(view, view.state.tr.setMeta(key, { index: next }));
}

/** Replaces the current match and moves to the next after it. */
export function replaceCurrent(view: EditorView, text: string): void {
  const { query, options, matches, index } = findState(view.state);
  const match = matches[index];
  if (!match) return;
  const tr = view.state.tr;
  tr.insertText(text, match.from, match.to);
  // The next match after the new text, which may itself hold the query.
  const found = findMatches(tr.doc, query, options);
  const after = found.findIndex((m) => m.from >= match.from + text.length);
  show(view, tr.setMeta(key, { index: Math.max(after, 0), matches: found }));
}

/** Replaces every match, in one step Mod+Z undoes. Returns how many. */
export function replaceAll(view: EditorView, text: string): number {
  const { matches } = findState(view.state);
  if (matches.length === 0) return 0;
  const tr = view.state.tr;
  // Last first, so the places still to do are where they were.
  for (const match of [...matches].reverse()) tr.insertText(text, match.from, match.to);
  view.dispatch(tr);
  return matches.length;
}

/** Stops finding: the marks go, the selection stays on the last match. */
export function clearFind(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(key, { query: "" }));
}
