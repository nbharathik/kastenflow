// Draws what changed between two versions of a page in an editor that shows
// one of them, in the page's own look: new words underlined, words that are
// gone struck through, whole blocks with a bar and a sign beside them. The
// document, the selection and the undo history stay as they are; what is not
// on the page stands in it as decorations (draw-plugin.ts).
//
// Only the blocks that changed are read and compared. The first ones are
// drawn at once, and a long list of changes goes on a little at a time.

import "./draw.css";

import { schemaCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";

import { scrollMotion } from "../../lib/motion";
import { say } from "../../lib/say";
import { openToggleAt } from "../pages/editor/blocks/folds";
import { filesOf } from "../pages/editor/files";
import { isBlankNode, milkdownCodec, topLevel } from "../pages/editor/milkdown-codec";
import { isLeft } from "../pages/editor/leaving";
import { revealPos } from "../pages/editor/sections/api";
import { loadMarkdown, type MarkdownCodec } from "../pages/markdown/lossless";
import { besideAnchor, currentBeside } from "./beside";
import { Comparison, type Part } from "./draw-nodes";
import { stillDrawing } from "./draw-dom";
import { drawKey, type DrawMeta, type DrawnSpec } from "./draw-plugin";
import { DEFINITION, gapAt, isList, placesIn, type Place } from "./places";
import type { Span, TextChange, TextChanges } from "./text-changes";

export interface Drawing {
  /** From textChanges(before, after): bodies without frontmatter. */
  all: TextChanges;
  /** Which of the two texts the editor shows now. */
  shows: "before" | "after";
  /** Something to put beside a change (its Keep and Undo); made once per change. */
  beside?: (change: TextChange) => HTMLElement | null;
}

/** This many changes are drawn at once, whatever it takes, and more while there is time; the rest are compared a little at a time. */
const AT_ONCE = 4;
const AT_ONCE_MS = 24;
const SLICE_MS = 12;
/** The page is laid out anew each time some are put in it, so they go in by the hundred. */
const TOGETHER = 100;

/** One change waiting to be drawn. */
interface Job {
  change: TextChange;
  draw(): Decoration[];
}

interface Session {
  drawing: Drawing;
  /** In the order of the page. */
  order: TextChange[];
  waiting: Job[];
  /** Compared, and not in the page yet. */
  ready: { decorations: Decoration[]; changes: Set<TextChange> };
  timer: ReturnType<typeof setTimeout> | null;
}

const sessions = new WeakMap<EditorView, Session>();
/** What was made to stand beside a change, for when it is drawn again. */
const besides = new WeakMap<TextChange, HTMLElement | null>();

const send = (view: EditorView, meta: DrawMeta) => view.dispatch(view.state.tr.setMeta(drawKey, meta).setMeta("addToHistory", false));

/** Draws the changes from `before` to `after` in an editor that shows one of the two; null takes the drawing away. */
export function drawChanges(view: EditorView, ctx: Ctx, drawing: Drawing | null): void {
  const was = sessions.get(view);
  if (was?.timer) clearTimeout(was.timer);
  sessions.delete(view);
  const state = isLeft(view) ? undefined : drawKey.getState(view.state);
  if (!state) return;
  if (!drawing || drawing.all.changes.length === 0) {
    if (was || state.set !== DecorationSet.empty) send(view, { start: [], id: null, more: false });
    return;
  }
  const jobs = jobsFor(view.state.doc, ctx, drawing);
  const session: Session = { drawing, order: jobs.map(({ change }) => change), waiting: jobs, ready: { decorations: [], changes: new Set() }, timer: null };
  sessions.set(view, session);
  prepare(session, AT_ONCE, AT_ONCE_MS);
  const id = session.order.some((change) => change.id === state.id) ? state.id : null;
  send(view, { start: taken(session), id, more: session.waiting.length > 0 });
  goOn(view, session);
}

/** Compares the next changes: `least` of them, and as many more as there is time for. */
function prepare({ waiting, ready }: Session, least: number, ms: number): void {
  const until = performance.now() + ms;
  for (let n = 0; waiting.length > 0 && (n < least || performance.now() < until); n++) {
    const { change, draw } = waiting.shift()!;
    ready.decorations.push(...draw());
    ready.changes.add(change);
  }
}

function taken(session: Session): Decoration[] {
  const { decorations } = session.ready;
  session.ready = { decorations: [], changes: new Set() };
  return decorations;
}

function goOn(view: EditorView, session: Session): void {
  if (session.waiting.length === 0 || session.timer) return;
  session.timer = setTimeout(() => {
    session.timer = null;
    if (sessions.get(view) !== session || view.isDestroyed) return;
    prepare(session, 1, SLICE_MS);
    if (session.waiting.length === 0 || session.ready.changes.size >= TOGETHER) send(view, { add: taken(session), more: session.waiting.length > 0 });
    goOn(view, session);
  }, 0);
}

/** Every change with how to draw it, in the order of the page. */
function jobsFor(doc: Node, ctx: Ctx, drawing: Drawing): Job[] {
  const { all, shows, beside } = drawing;
  const after = shows === "after";
  const [text, blocks] = after ? [all.after, all.afterBlocks] : [all.before, all.beforeBlocks];
  const codec = milkdownCodec(ctx);
  const files = filesOf(ctx);
  const still = stillDrawing(ctx.get(schemaCtx), (src) => files?.url(src) ?? src);
  const compared = (draw: (comparison: Comparison) => void): Decoration[] => {
    const comparison = new Comparison(shows, still);
    draw(comparison);
    return comparison.found;
  };
  let places: Place[] | null = null;
  try {
    places = placesIn(doc, text, blocks, codec);
  } catch {
    // Compared as two whole pages below.
  }
  if (!places) {
    const found = attempt(() => compared((one) => wholePages(one, doc, codec, drawing)), []);
    return all.changes.map((change) => {
      const own = found.filter(({ spec }) => (spec as DrawnSpec).change === change.id);
      return { change, draw: () => (own.length === 0 ? [] : [...own, ...besideOf(change, Math.min(...own.map(({ from }) => from)), beside)]) };
    });
  }
  const here = places;
  const other = otherVersion(codec, drawing);
  const spanOf = ({ beforeBlocks, afterBlocks }: TextChange["parts"][number]): Span => (after ? afterBlocks : beforeBlocks);
  const startOf = (change: TextChange): number => {
    // A block that moved is drawn where it stands on the page.
    const { from, to } = spanOf(change.parts[after ? change.parts.length - 1 : 0]!);
    return from < to ? here[from]!.from : gapAt(here, from, null);
  };
  const draw = (change: TextChange) => (one: Comparison) => {
    one.change = change.id;
    for (const part of change.parts) {
      const span = spanOf(part);
      const mine = here.slice(span.from, span.to).filter((place, i, own) => place.node !== null && place.from !== own[i - 1]?.from);
      const parts = mine.map(({ node, from, list }): Part => ({ node: node!, pos: from, list: list?.node ?? null }));
      if (change.kind === "moved") {
        if (parts.length > 0) parts.forEach((block) => one.moved(block));
        else if (!after) one.movesTo(gapAt(here, span.from, null));
        continue;
      }
      const theirs = other(after ? part.beforeBlocks : part.afterBlocks);
      // The address a link refers to is on neither page to be seen.
      if (parts.length === 0 && theirs.length === 0) one.unseen(gapAt(here, span.from, null));
      one.run(parts, theirs, gapAt(here, span.from, theirs[0]?.list ?? null));
      if (one.found.length === 0) parts.forEach((block) => one.spelled(block));
    }
  };
  const jobs = all.changes.map((change) => {
    const start = startOf(change);
    const plain = () => compared((one) => {
      one.change = change.id;
      change.parts.forEach((part) => here.slice(spanOf(part).from, spanOf(part).to).forEach(({ node, from, list }) => void (node && one.whole({ node, pos: from, list: list?.node ?? null }))));
    });
    return { change, start, draw: () => [...attempt(() => compared(draw(change)), plain), ...besideOf(change, start, beside)] };
  });
  return jobs.sort((a, b) => a.start - b.start);
}

/** A drawing must never stop the editor: what cannot be compared is shown another way. */
function attempt(draw: () => Decoration[], otherwise: Decoration[] | (() => Decoration[])): Decoration[] {
  try {
    return draw();
  } catch {
    return typeof otherwise === "function" ? otherwise() : otherwise;
  }
}

function besideOf(change: TextChange, pos: number, beside: Drawing["beside"]): Decoration[] {
  if (!beside) return [];
  if (!besides.has(change)) besides.set(change, attempted(() => beside(change)));
  const content = besides.get(change);
  if (!content) return [];
  return [Decoration.widget(pos, () => besideAnchor(content, change.id), { side: -3, marks: [], ignoreSelection: true, stopEvent: () => true, change: change.id } satisfies DrawnSpec & Parameters<typeof Decoration.widget>[2])];
}

function attempted(make: () => HTMLElement | null): HTMLElement | null {
  try {
    return make();
  } catch {
    return null;
  }
}

/** Reads some blocks of the version that is not on the page, with the addresses its links refer to. */
function otherVersion(codec: MarkdownCodec<Node>, { all, shows }: Drawing): (span: Span) => Part[] {
  const [text, blocks] = shows === "after" ? [all.before, all.beforeBlocks] : [all.after, all.afterBlocks];
  let definitions: string | null = null;
  return ({ from, to }) => {
    if (from === to) return [];
    const src = text.slice(blocks[from]!.start, blocks[to - 1]!.end);
    definitions ??= blocks.filter((block) => DEFINITION.test(block.src)).map((block) => block.src).join("\n\n");
    return partsOf(loadMarkdown(codec, src, src.includes("[") ? definitions : "").nodes);
  };
}

/** Blocks one by one, with each item of a list by itself. */
const partsOf = (nodes: readonly Node[]): Part[] => nodes.filter((node) => !isBlankNode(node)).flatMap((node): Part[] => (isList(node) ? topLevel(node).map((item) => ({ node: item, pos: 0, list: node })) : [{ node, pos: 0, list: null }]));

/** When it cannot be told which block is where: the page against all of the other version. */
function wholePages(one: Comparison, doc: Node, codec: MarkdownCodec<Node>, { all, shows }: Drawing): void {
  const parts: Part[] = [];
  doc.forEach((node, pos) => {
    if (isBlankNode(node)) return;
    if (!isList(node)) return void parts.push({ node, pos, list: null });
    node.forEach((item, offset) => void parts.push({ node: item, pos: pos + 1 + offset, list: node }));
  });
  let at = 0;
  const each = () => all.changes[Math.min(at++, all.changes.length - 1)]!.id;
  one.run(parts, partsOf(loadMarkdown(codec, shows === "after" ? all.before : all.after).nodes), 0, each);
}

/** The changes that are drawn, in the order of the page, and their first element. */
export function drawnChanges(view: EditorView): { id: string; element: HTMLElement | null }[] {
  const session = sessions.get(view);
  const state = isLeft(view) ? undefined : drawKey.getState(view.state);
  if (!session || !state) return [];
  const drawn = new Set(state.set.find().map(({ spec }) => (spec as DrawnSpec).change));
  const waiting = new Set([...session.waiting.map(({ change }) => change), ...session.ready.changes]);
  const elements = new Map<string, HTMLElement>();
  for (const element of view.dom.querySelectorAll<HTMLElement>("[data-change]")) if (!elements.has(element.dataset.change!)) elements.set(element.dataset.change!, element);
  return session.order.filter((change) => drawn.has(change.id) || waiting.has(change)).map(({ id }) => ({ id, element: elements.get(id) ?? null }));
}

/** Marks a change as the current one where it stands: after a drawing in which it has another id. */
export function markChange(view: EditorView, id: string): void {
  if (!sessions.has(view)) return;
  send(view, { id });
  currentBeside(id);
  for (const one of view.dom.querySelectorAll<HTMLElement>(".ProseMirror-widget.changes-block")) one.classList.toggle("is-current-change", one.dataset.change === id);
}

const SAID: Record<TextChange["kind"], string> = { added: "added", removed: "removed", changed: "changed", moved: "moved" };

/** Scrolls to a change, marks it as the current one and says which it is; with `focus`, what stands beside it takes the focus.
 * Answers whether it is drawn. */
export function showChange(view: EditorView, id: string, how: { focus?: boolean } = {}): boolean {
  const session = sessions.get(view);
  // Not drawn yet: up to this one now, and the rest after it.
  const waiting = session?.waiting.findIndex(({ change }) => change.id === id) ?? -1;
  if (session && waiting >= 0) prepare(session, waiting + 1, 0);
  if (session && [...session.ready.changes].some((change) => change.id === id)) send(view, { add: taken(session), more: session.waiting.length > 0 });
  const at = drawKey.getState(view.state)?.set.find(undefined, undefined, (spec: DrawnSpec) => spec.change === id) ?? [];
  const index = drawnChanges(view).findIndex((one) => one.id === id);
  if (!session || at.length === 0 || index < 0) return false;
  for (const { from } of at) open(view, from);
  markChange(view, id);
  const { element } = drawnChanges(view)[index]!;
  if (element) scrollTo(element);
  const { kind } = session.order.find((change) => change.id === id)!;
  say(`Change ${index + 1} of ${session.order.length}, ${SAID[kind]}`, { about: "change" });
  if (how.focus) besideElement(view, id)?.querySelector<HTMLElement>("button, a[href], [tabindex]")?.focus({ preventScroll: true });
  return true;
}

const besideElement = (view: EditorView, id: string) => {
  const change = sessions.get(view)?.order.find((one) => one.id === id);
  return change ? besides.get(change) : null;
};

/** Unfolds what hides a place: its section, and the toggles round it. */
function open(view: EditorView, pos: number): void {
  revealPos(view, pos);
  const $pos = view.state.doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) openToggleAt($pos.before(depth), view);
}

function scrollerOf(element: HTMLElement): HTMLElement | null {
  const main = element.closest<HTMLElement>(".kasten-page-main");
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight) return at;
    if (at === main) return main;
  }
  return main;
}

/** Brings a change into the middle of the page, or its start to the upper part when it is longer than that. */
function scrollTo(element: HTMLElement): void {
  const scroller = scrollerOf(element);
  if (!scroller?.scrollTo) return;
  const [box, room] = [element.getBoundingClientRect(), scroller.getBoundingClientRect()];
  const lead = Math.max((room.height - box.height) / 2, room.height / 6);
  scroller.scrollTo({ top: scroller.scrollTop + box.top - room.top - lead, behavior: scrollMotion() });
}
