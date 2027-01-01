// Find and replace in a page: every place the text occurs is marked, one
// is the current, and replacing goes through one transaction, so Mod+Z
// undoes a whole "Replace all". Matching never runs across a block's end or
// an inline node such as a page link; it ignores case and finds the text
// inside words unless "Match case" and "Whole word" say otherwise.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type DecorationSource, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { openToggleAt } from "../blocks/folds";
import { isTitle } from "../blocks/titles";
import { changedBlocks, remarked } from "../changed-span";
import { revealPos } from "../sections/api";
import { NO_OPTIONS, type FindOptions } from "./options";

export { NO_OPTIONS, type FindOptions };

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

const WORD_BEFORE = /[\p{L}\p{N}\p{M}_]$/u;
const WORD_AFTER = /^[\p{L}\p{N}_]/u;
/** An accent written as a character of its own belongs to the letter before it: `cafe` is not in `café`. */
const ACCENT = /^\p{M}/u;

/** In small letters, each where it was: only a Turkish İ would become two characters, and move all that comes after it. */
const lowered = (text: string) => text.replaceAll("İ", "i").toLowerCase();

/** Where `query` occurs in `doc`, in the order it stands; only in the blocks between `from` and `to` when given. */
export function findMatches(doc: Node, query: string, options: Partial<FindOptions> = {}, from = 0, to = doc.content.size): Match[] {
  const { matchCase = false, wholeWord = false } = options;
  const needle = matchCase ? query : lowered(query);
  if (!needle) return [];
  const found: Match[] = [];
  /** Where the needle stands in `text`, as [start, end) pairs. */
  const occurrences = (text: string): [number, number][] => {
    const hay = matchCase ? text : lowered(text);
    const out: [number, number][] = [];
    for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
      const end = i + needle.length;
      if (ACCENT.test(text.slice(end, end + 2))) continue;
      if (wholeWord && (WORD_BEFORE.test(text.slice(Math.max(0, i - 2), i)) || WORD_AFTER.test(text.slice(end, end + 2)))) continue;
      out.push([i, end]);
    }
    return out;
  };
  doc.nodesBetween(from, to, (node, pos) => {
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

const markOf = (m: Match, current: boolean) => Decoration.inline(m.from, m.to, { class: current ? "kasten-find-match is-current" : "kasten-find-match" }, { match: current ? "current" : "other" });

/** A match in a block of code, from where its text starts. */
export interface CodeMatch extends Match {
  current: boolean;
}

/** The matches among the marks a block is drawn with. */
export function matchesIn(marks: DecorationSource): CodeMatch[] {
  const found: CodeMatch[] = [];
  marks.forEachSet((set) => found.push(...set.find(undefined, undefined, (spec) => spec.match !== undefined).map(({ from, to, spec }) => ({ from, to, current: spec.match === "current" }))));
  return found.sort((a, b) => a.from - b.from);
}

function decorate(doc: Node, matches: Match[], index: number): DecorationSet {
  if (matches.length === 0) return DecorationSet.empty;
  return DecorationSet.create(
    doc,
    matches.map((m, i) => markOf(m, i === index)),
  );
}

/** `old` after a change of the page, or with another match as the current one: only the blocks that changed are searched
 * again, and the matches around them move along. */
function followed(old: FindState, tr: Transaction, wanted: number): FindState {
  const span = changedBlocks(tr);
  const moved = span ? old.matches.map((m) => ({ from: tr.mapping.map(m.from, 1), to: tr.mapping.map(m.to, -1) })) : old.matches;
  // One that was in a block taken out has no words left.
  const kept = moved.filter((m) => m.from < m.to);
  const matches = span ? [...kept.filter((m) => m.from < span.from), ...findMatches(tr.doc, old.query, old.options, span.from, span.to), ...kept.filter((m) => m.from >= span.to)] : old.matches;
  const index = matches.length === 0 ? 0 : Math.min(Math.max(wanted, 0), matches.length - 1);
  const [was, is] = [moved[old.index], matches[index]];
  const outside = (m: Match | undefined): m is Match => m !== undefined && !(span && m.from >= span.from && m.from < span.to);
  const again = matches.flatMap((m, i) => (!outside(m) || m === was || m === is ? [markOf(m, i === index)] : []));
  const spans = [...(span ? [span] : []), ...[was, is].filter(outside)];
  return { ...old, index, matches, decorations: remarked(old.decorations.map(tr.mapping, tr.doc), tr.doc, spans, again) };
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
          if (meta?.query === undefined && !meta?.options && !meta?.matches) return followed(old, tr, meta?.index ?? old.index);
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

/** Opens what hides the words at `pos`: the toggles around them and the folded section they are in. */
export function reveal(view: EditorView, pos: number): void {
  const $pos = view.state.doc.resolve(pos);
  // Words in a block's own title show without opening it.
  for (let depth = $pos.depth - (isTitle($pos.parent) ? 2 : 1); depth > 0; depth--) openToggleAt($pos.before(depth), view);
  revealPos(view, pos);
}

/** What a project's tabs, and the find bar once it is here, cover at the top of the pane. */
const COVERED = 96;

/** How long what stands above a match may still grow after the page opened. */
const SETTLE_MS = 400;

/** Dispatches `tr`, then shows the current match: opens what hides it, selects
 * it and scrolls to it, without taking focus. Opening comes before the
 * selection, or a folded section's guard would move the caret out of it. */
function show(view: EditorView, tr: Transaction): void {
  view.dispatch(tr);
  const { matches, index } = findState(view.state);
  const match = matches[index];
  if (!match) return;
  reveal(view, match.from);
  const { state } = view;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, match.from, match.to)).scrollIntoView());
  bringIntoSight(view, match.from);
  // Once more when a page that is just opening has settled, unless another match is shown by then.
  const shown = findState(view.state);
  setTimeout(() => !view.isDestroyed && findState(view.state) === shown && bringIntoSight(view, match.from), SETTLE_MS);
}

function bringIntoSight(view: EditorView, pos: number): void {
  if (bars.has(view)) showMatch(view);
  else if (!view.hasFocus()) scrollTo(view, pos);
}

/** The editor only scrolls to its selection while it has the keyboard, and it may be elsewhere: a match out of sight comes to the middle. */
function scrollTo(view: EditorView, pos: number): void {
  const { node } = view.domAtPos(pos);
  const line = node instanceof HTMLElement ? node : node.parentElement;
  const pane = line?.closest(".kasten-page-main")?.getBoundingClientRect();
  if (!line || !pane) return;
  const { top, bottom } = line.getBoundingClientRect();
  if (top < pane.top + COVERED || bottom > pane.bottom) line.scrollIntoView?.({ block: "center" });
}

/** The bar that hangs over each page's text while it is open. */
const bars = new WeakMap<EditorView, HTMLElement>();
export const setFindBar = (view: EditorView, bar: HTMLElement | null): void => void (bar ? bars.set(view, bar) : bars.delete(view));

/** Where a place in a block of code is on the screen, by the block's element: its text is the code editor's own, which draws only
 * the lines in sight. */
export const codePlaces = new WeakMap<globalThis.Node, (at: number) => { top: number; bottom: number } | null>();

function placeOf(view: EditorView, pos: number): { top: number; bottom: number } {
  const $pos = view.state.doc.resolve(pos);
  const block = $pos.parent.type.spec.code ? view.nodeDOM($pos.before()) : null;
  return (block && codePlaces.get(block)?.($pos.parentOffset)) ?? view.coordsAtPos(pos);
}

/** The room left between the bar and a match under it. */
const UNDER_BAR = 12;

/** Scrolls the current match into sight and out from under the bar, as far as the page goes. The editor's own
 * scrolling does nothing while the find field has the focus. */
export function showMatch(view: EditorView): void {
  const { matches, index } = findState(view.state);
  const match = matches[index];
  const bar = bars.get(view)?.getBoundingClientRect();
  if (!match || !bar?.height) return;
  let box = view.dom.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (!box) return;
  const seen = box.getBoundingClientRect();
  const { top, bottom } = placeOf(view, match.from);
  const highest = bar.bottom + UNDER_BAR;
  if (top < highest) box.scrollTop -= highest - top;
  // One further down comes up to a third of what is in sight, with the words after it.
  else if (bottom > seen.bottom - UNDER_BAR) box.scrollTop += top - Math.max(highest, seen.top + seen.height / 3);
}

/** Looks for `query`, from the match nearest the caret. */
export function setQuery(view: EditorView, query: string, stay = false): void {
  const from = view.state.selection.from;
  const matches = findMatches(view.state.doc, query, findState(view.state).options);
  const index = Math.max(0, matches.findIndex((m) => m.to >= from));
  const tr = view.state.tr.setMeta(key, { query, index, matches });
  // Only marked: the person is writing somewhere else in the page.
  if (stay) view.dispatch(tr);
  else show(view, tr);
}

/** How long words stay lit in a page that was opened at them, and how long their light takes to go (find.css). */
const LIT_MS = 3500;
const OUT_MS = 200;

/** What a page was last opened at: Mod+F goes on from it. */
const opened = new WeakMap<EditorView, string>();
export const openedAt = (view: EditorView): string | undefined => opened.get(view);

/** Goes to `query` in a page that is opened at it: the words light up for a moment, and the caret stands after them, to go on
 * writing there. The light goes by itself, or as soon as the person does something. No find bar: nobody asked to find. */
export function goToWords(view: EditorView, query: string): void {
  setQuery(view, query);
  const lit = findState(view.state);
  const match = lit.matches[lit.index];
  if (!match) return;
  opened.set(view, query);
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, match.to)));
  view.focus();
  const around = view.dom.parentElement;
  const window = view.dom.ownerDocument.defaultView!;
  const put = (out: boolean) => {
    for (const event of ["pointerdown", "keydown"]) window.removeEventListener(event, now, true);
    clearTimeout(timer);
    if (around) delete around.dataset.lightOut;
    // The find bar, or another search, may have the marks by now.
    if (out && !view.isDestroyed && !bars.has(view) && findState(view.state).query === query) clearFind(view);
  };
  const now = () => put(true);
  let timer = window.setTimeout(() => {
    if (around) around.dataset.lightOut = "";
    timer = window.setTimeout(now, OUT_MS);
  }, LIT_MS);
  for (const event of ["pointerdown", "keydown"]) window.addEventListener(event, now, true);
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

/** Puts `text` in the place of `match` with the look of its first letter: the whole text of a link stays a link, code stays code. */
function put(tr: Transaction, match: Match, text: string): void {
  if (!text) return void tr.delete(match.from, match.to);
  const marks = tr.doc.nodeAt(match.from)?.marks ?? [];
  tr.replaceWith(match.from, match.to, tr.doc.type.schema.text(text, marks));
}

/** Replaces the current match and moves to the next after it. */
export function replaceCurrent(view: EditorView, text: string): void {
  const { query, options, matches, index } = findState(view.state);
  const match = matches[index];
  if (!match || !view.editable) return;
  const tr = view.state.tr;
  put(tr, match, text);
  // The next match after the new text, which may itself hold the query.
  const found = findMatches(tr.doc, query, options);
  const after = found.findIndex((m) => m.from >= match.from + text.length);
  show(view, tr.setMeta(key, { index: Math.max(after, 0), matches: found }));
}

/** Replaces every match, in one step Mod+Z undoes. Returns how many. */
export function replaceAll(view: EditorView, text: string): number {
  const { matches } = findState(view.state);
  if (matches.length === 0 || !view.editable) return 0;
  const tr = view.state.tr;
  // Last first, so the places still to do are where they were.
  for (const match of [...matches].reverse()) put(tr, match, text);
  view.dispatch(tr);
  return matches.length;
}

/** Stops finding: the marks go, the selection stays on the last match. */
export function clearFind(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(key, { query: "" }));
}
