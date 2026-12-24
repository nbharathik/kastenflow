// A large paste (a log, a whole file, a long article) goes in a part at a
// time, with the window free between the parts, so that typing, scrolling and
// the cursor keep answering while it lands.
//
// The first blocks and the last go in at once, as a short paste does: they join
// the line at the cursor, and the cursor is after them. The rest lands between
// them. Only that first change is kept for undo: what lands later lies inside
// it, so one undo takes back all of it, however long it took and whatever else
// was typed meanwhile. The note is told what is still to come, so a page that is
// saved or closed half-way has all of the text (markdown/arrivals.ts).

import type { Ctx } from "@milkdown/kit/ctx";
import { schemaCtx } from "@milkdown/kit/core";
import { closeHistory, isHistoryTransaction } from "@milkdown/kit/prose/history";
import { Fragment, Slice, type Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import type { Arrival } from "../markdown/arrivals";
import { tabbedRows, tableOf } from "./clipboard/tables";
import { wordsAlone } from "./clipboard/words-alone";
import { milkdownCodec, topLevel } from "./milkdown-codec";
import { sliceFeed, textFeed, weightOf, type Feed, type Part } from "./paste-feed";
import { LOAD_META } from "./sections/key";
import { arrivalsIn } from "./session";

/** A paste longer than this many characters goes in parts. */
export const BIG_PASTE_CHARS = 20_000;
/** The size of the first part, and how small and how large a later one gets: each is cut so that it holds the page for about `PART_MS`. */
const PART_CHARS = 8_000;
const [LEAST, MOST] = [3_000, 40_000];
const PART_MS = 24;

/** A paste on its way in. */
interface Going {
  feed: Feed;
  size: number;
  running: boolean;
  /** How the note knows it; null while its blocks are saved like anything typed. */
  arrival: Arrival<Node> | null;
  /** Blocks that landed last and the note was not told of, because they are written together with the next ones. */
  waiting: number;
  /** The last block the note was told of, as it was then: the next part may go on with it. */
  told: Node | null;
}

/** Where a paste is in the page, kept in step with every change. */
interface Track {
  going: Going;
  from: number;
  to: number;
  /** Where the next part goes; null once all of it was taken back or deleted. */
  seam: number | null;
  /** How far after `from` that was, and the blocks on both sides of it: when an undo or redo brings them back, the paste goes on. */
  gone: { offset: number; before: Node | null; after: Node | null } | null;
}

type Meta = { start: Track } | { end: Going };

const key = new PluginKey<readonly Track[]>("KASTEN_PASTE_BIG");
const tracksOf = (state: EditorState) => key.getState(state) ?? [];
const live = (state: EditorState) => tracksOf(state).filter((track) => track.seam !== null);

/** Taken back pastes are kept this long back, in case they are brought back. */
const KEPT = 4;

const listeners = new WeakMap<EditorView, Set<() => void>>();

/** Whether a large paste is still going into this page; the page's own save waits for its end. */
export const bigPasteBusy = (view: EditorView): boolean => live(view.state).length > 0;

/** Calls `fn` each time a large paste into `view` has ended (all in, or taken back). Returns how to stop. */
export function onBigPasteSettled(view: EditorView, fn: () => void): () => void {
  const set = listeners.get(view) ?? new Set<() => void>();
  listeners.set(view, set);
  set.add(fn);
  return () => void set.delete(fn);
}

/** The window's next turn, or one some time later: whatever it has waiting (keys, scrolling, painting) runs first. */
const nextTurn = (after = 0) => new Promise<void>((done) => setTimeout(done, after));
/** How long a word being put together with an input method is left alone before it is looked at again. */
const COMPOSING_MS = 100;

/** Follows a paste through a change. */
function follow(track: Track, tr: Transaction, old: EditorState): Track {
  const [from, to] = [tr.mapping.mapResult(track.from, -1), tr.mapping.mapResult(track.to, 1)];
  const next = { ...track, from: from.pos, to: to.pos };
  if (track.seam === null) {
    const back = from.pos + (track.gone?.offset ?? 0);
    return track.gone && isHistoryTransaction(tr) && standsAt(tr.doc, back, track.gone) ? { ...next, seam: back, gone: null } : next;
  }
  const seam = tr.mapping.mapResult(track.seam, 1);
  if (!(seam.deletedAcross && from.deletedAfter && to.deletedBefore)) return { ...next, seam: seam.pos };
  const { nodeBefore: before, nodeAfter: after } = old.doc.resolve(track.seam);
  return { ...next, seam: null, gone: { offset: track.seam - track.from, before, after } };
}

/** Whether `at` lies between these two blocks. */
function standsAt(doc: Node, at: number, { before, after }: { before: Node | null; after: Node | null }): boolean {
  if (at > doc.content.size) return false;
  const $at = doc.resolve(at);
  const same = (a: Node | null, b: Node | null) => a === b || (a !== null && b !== null && a.eq(b));
  return same($at.nodeBefore, before) && same($at.nodeAfter, after);
}

/** Where `node` itself (not one like it) stands in `doc`. */
function positionOf(doc: Node, node: Node): number | null {
  let found: number | null = null;
  doc.descendants((child, pos) => {
    if (child === node) found = pos;
    return found === null && !child.isTextblock;
  });
  return found;
}

/** The place between blocks at `seam`: a change that joined the lines on both sides of it leaves it inside one, and then it is after that. */
function betweenBlocks(doc: Node, seam: number): number {
  const $at = doc.resolve(Math.min(seam, doc.content.size));
  return $at.parent.isTextblock ? $at.after() : $at.pos;
}

/** Puts `part` in at `seam`; returns the place after it, and whether its first block went into the one before. */
function put(tr: Transaction, seam: number, part: Part): { seam: number; joined: boolean } {
  const [first, ...others] = part.nodes;
  if (!first) return { seam, joined: false };
  const before = tr.doc.resolve(seam).nodeBefore;
  const joined = part.joins && before?.type === first.type;
  // More rows for a table that was deleted meanwhile are a table of their own.
  const nodes = joined ? others : [first.type.validContent(first.content) ? first : (first.type.createAndFill(first.attrs, first.content) ?? first), ...others];
  let at = seam;
  if (joined) {
    tr.insert(at - 1, first.content);
    at += first.content.size;
  }
  if (nodes.length > 0) {
    tr.insert(at, nodes);
    at += nodes.reduce((size, node) => size + node.nodeSize, 0);
  }
  return { seam: at, joined };
}

/** Puts the first and the last blocks in at the cursor. False when this is not a place for blocks: then it is pasted in one go. */
function begin(view: EditorView, feed: Feed): boolean {
  const { state } = view;
  const { schema, selection } = state;
  const { paragraph } = schema.nodes;
  const { $from } = selection;
  if (!paragraph || $from.parent.type.spec.code || inTable($from)) return false;
  const slice = (between: Node[]) => new Slice(Fragment.from([...feed.first.nodes, ...between, ...feed.last.nodes]), feed.depth.start, feed.depth.end);
  // The place between them is where a block put there comes to stand.
  const mark = paragraph.create();
  const seam = positionOf(state.tr.replaceSelection(slice([mark])).doc, mark);
  if (seam === null) return false;
  const tr = state.tr.replaceSelection(slice([]));
  const $seam = tr.doc.resolve(seam);
  const takes = (name: string) => !schema.nodes[name] || $seam.parent.canReplaceWith($seam.index(), $seam.index(), schema.nodes[name]);
  const as = $seam.nodeAfter?.type === feed.last.nodes[0]?.type;
  if ($seam.parent.isTextblock || !$seam.nodeBefore || !as || !["paragraph", "heading", "code_block", "bullet_list", "table"].every(takes)) return false;

  let [from, to] = [seam, seam];
  tr.mapping.maps.forEach((map, i) => {
    const later = tr.mapping.slice(i + 1);
    map.forEach((_from, _to, start, end) => void ([from, to] = [Math.min(from, later.map(start, -1)), Math.max(to, later.map(end, 1))]));
  });
  const going: Going = { feed, size: PART_CHARS, running: false, arrival: null, waiting: feed.open, told: null };
  view.dispatch(closeHistory(tr).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste").setMeta(key, { start: { going, from, to, seam, gone: null } } satisfies Meta));
  tellNote(view, going);
  return true;
}

const inTable = ($from: { depth: number; node(depth: number): Node }) => Array.from({ length: $from.depth }, (_, i) => $from.node(i + 1)).some((node) => node.type.name === "table");

/** Tells the note of the blocks that just went in, and how to write what is still to come. */
function tellNote(view: EditorView, going: Going): void {
  const track = live(view.state).find((one) => one.going === going);
  const { doc } = view.state;
  const $seam = track && doc.resolve(track.seam!);
  if (!$seam || $seam.depth > 0) return;
  const { feed } = going;
  const seam = $seam.index();
  const at = { from: doc.resolve(track.from).index(0), whole: seam - going.waiting, seam, to: doc.resolve(track.to).indexAfter(0) };
  // Nothing is still to come with a paste that was taken back.
  const rest = () => (live(view.state).some((one) => one.going === going) ? feed.rest() : null);
  going.arrival = arrivalsIn(view)?.begin(topLevel(doc), at, rest, { first: feed.first.own, last: feed.last.own }) ?? null;
  going.told = $seam.nodeBefore;
}

/** Whether the caret is on the screen: the page then goes on showing it while blocks land above it. */
function caretShown(view: EditorView): boolean {
  if (!view.hasFocus()) return false;
  const { left, top } = view.coordsAtPos(view.state.selection.head);
  const at = view.root.elementFromPoint?.(left, top + 1);
  return at != null && view.dom.contains(at);
}

/** Puts the next part in. False when that was all. */
function land(view: EditorView, track: Track): boolean {
  const { going } = track;
  const part = going.feed.next(going.size);
  if (!part) {
    end(view, going);
    return false;
  }
  const tr = view.state.tr;
  const seam = betweenBlocks(tr.doc, track.seam!);
  const before = tr.doc.resolve(seam).nodeBefore;
  const { joined } = put(tr, seam, part);
  if (caretShown(view)) tr.scrollIntoView();
  view.dispatch(tr.setMeta("addToHistory", false));
  landed(view, going, part, joined ? before : null);
  return true;
}

/** Hands the note the blocks that landed before the seam, with their own Markdown. `grown` is the block the first of them went on
 * with, as it was before. */
function landed(view: EditorView, going: Going, part: Part, grown: Node | null): void {
  const arrivals = arrivalsIn(view);
  const seam = live(view.state).find((one) => one.going === going)?.seam;
  if (!going.arrival || !arrivals || seam == null) return;
  const { doc } = view.state;
  const $seam = doc.resolve(seam);
  const [untold, waiting] = [going.waiting + part.nodes.length - (grown && !part.own ? 1 : 0), going.feed.open];
  going.waiting = waiting;
  if (!part.own && untold === waiting) return;
  const at = $seam.index();
  const nodes = $seam.depth > 0 ? [] : topLevel(doc).slice(Math.max(0, at - untold), at - waiting);
  const { told } = going;
  // Somebody wrote in the list this part goes on with: the note is told what was pasted, so that a save sees what is new in it.
  if (part.own && grown && told && nodes[0] && !grown.eq(told)) nodes[0] = told.copy(told.content.append(part.nodes[0]!.content));
  going.told = nodes.at(-1) ?? told;
  if (!arrivals.land(going.arrival, nodes, part.own, grown !== null && part.own !== null)) forget(view, going);
}

/** The note treats what is still to come like anything typed. */
function forget(view: EditorView, going: Going): void {
  if (going.arrival) arrivalsIn(view)?.end(going.arrival);
  going.arrival = null;
}

/** All of it is in. */
function end(view: EditorView, going: Going): void {
  forget(view, going);
  view.dispatch(view.state.tr.setMeta("addToHistory", false).setMeta(key, { end: going } satisfies Meta));
}

/** Nothing is on its way in any more: the page can be saved. */
function settled(view: EditorView): void {
  if (!view.isDestroyed && !bigPasteBusy(view)) for (const fn of [...(listeners.get(view) ?? [])]) fn();
}

/** Puts the parts in one after the other, each when the window had its turn. */
async function run(view: EditorView, going: Going): Promise<void> {
  if (going.running) return;
  going.running = true;
  try {
    for (;;) {
      await nextTurn(view.composing ? COMPOSING_MS : 0);
      if (view.isDestroyed) return;
      const track = live(view.state).find((one) => one.going === going);
      if (!track) break;
      // A word being put together with an input method is not disturbed.
      if (view.composing) continue;
      const began = performance.now();
      if (!land(view, track)) break;
      const took = Math.max(1, performance.now() - began);
      going.size = Math.round(Math.min(MOST, Math.max(LEAST, going.size * Math.min(2, Math.max(0.5, PART_MS / took)))));
    }
  } finally {
    going.running = false;
  }
}

/** Puts in at once what is still to come and could not be written for the note otherwise: the page is about to be saved. */
export function finishBigPaste(view: EditorView): void {
  for (const { going } of live(view.state)) {
    if (going.arrival && going.feed.open === 0) continue;
    forget(view, going);
    const seam = live(view.state).find((one) => one.going === going)?.seam;
    if (seam == null) continue;
    const tr = view.state.tr;
    let at = betweenBlocks(tr.doc, seam);
    for (let part = going.feed.next(Infinity); part; part = going.feed.next(Infinity)) at = put(tr, at, part).seam;
    view.dispatch(tr.setMeta("addToHistory", false).setMeta(key, { end: going } satisfies Meta));
  }
}

/** Shown where the next part goes in. */
function sign(): HTMLElement {
  const note = document.createElement("p");
  note.className = "kasten-saving";
  note.textContent = "Pasting the rest…";
  return note;
}

export const pasteBig = $prose((ctx: Ctx) => {
  const empty = () => ctx.get(schemaCtx).nodes.paragraph!.create();
  /** The view whose text is being read right now, for this plugin to take over. */
  let reading: EditorView | null = null;
  return new Plugin<readonly Track[]>({
    key,
    state: {
      init: () => [],
      apply(tr, tracks, old) {
        // Another page is shown in this editor.
        if (tr.getMeta(LOAD_META)) return [];
        const meta = tr.getMeta(key) as Meta | undefined;
        let next = tracks;
        if (tr.docChanged && tracks.length > 0) next = tracks.map((track) => follow(track, tr, old));
        if (meta && "start" in meta) next = [...next.filter((track) => track.seam !== null), ...next.filter((track) => track.seam === null).slice(-KEPT), meta.start];
        if (meta && "end" in meta) next = next.filter((track) => track.going !== meta.end);
        return next;
      },
    },
    view: () => ({
      update(view, was) {
        for (const track of live(view.state)) if (!track.going.running) void run(view, track.going);
        // All in, or taken back half-way.
        if (live(was).length > 0 && !bigPasteBusy(view)) queueMicrotask(() => settled(view));
      },
    }),
    props: {
      decorations(state) {
        const seams = live(state).map((track) => track.seam!);
        return seams.length > 0 ? DecorationSet.create(state.doc, seams.map((seam) => Decoration.widget(seam, sign, { side: -1, ignoreSelection: true, key: "kasten-pasting" }))) : null;
      },
      handlePaste(view, _event, slice) {
        if (reading !== view) return false;
        reading = null;
        let weight = 0;
        slice.content.forEach((node) => void (weight += weightOf(node)));
        if (weight <= BIG_PASTE_CHARS) return false;
        const feed = sliceFeed(milkdownCodec(ctx), slice, empty, PART_CHARS);
        return feed !== null && begin(view, feed);
      },
      handleDOMEvents: {
        paste(view, event) {
          if (!view.editable) return false;
          const data = event.clipboardData;
          // Files, and code from an editor that says its language, have their own readers.
          if (!data || data.files.length > 0 || data.getData("vscode-editor-data")) return false;
          const words = wordsAlone(view);
          const html = words ? "" : data.getData("text/html");
          const long = html || data.getData("text/plain");
          if (long.length <= BIG_PASTE_CHARS) return false;
          if (html || words) {
            // Read as the editor reads formatted text, and words alone; `handlePaste` above takes it from there when there is much in it.
            reading = view;
            try {
              const pasted = new ClipboardEvent("paste");
              if (!(words ? view.pasteText(long, pasted) : view.pasteHTML(html, pasted))) return false;
            } finally {
              reading = null;
            }
          } else {
            const codec = milkdownCodec(ctx);
            // Rows of a spreadsheet become one table.
            const rows = tabbedRows(long);
            const feed = rows ? sliceFeed(codec, new Slice(Fragment.from(tableOf(ctx.get(schemaCtx), rows)), 0, 0), empty, PART_CHARS) : textFeed(codec, long, empty, PART_CHARS);
            if (!feed || !begin(view, feed)) return false;
          }
          event.preventDefault();
          return true;
        },
      },
    },
  });
});
