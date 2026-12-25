// Folding: what a section holds comes or goes at once, and everything under
// it slides from where it stood to where it stands. Only `translate` and
// `opacity` change, so the page is laid out once and never on the way. What
// is folded out fades in, and a fold turned round half-way goes on from
// where things are seen. Nothing moves while motion is off; where the
// computer asks for less motion only the fade is left.
//
// The header stays where it was pressed: if the page got shorter than it was
// scrolled, or a header that stuck to the top lost its rows, the page is
// scrolled to hold it. What is left of a move (the page ends there, or its
// content is centred) is slid too.
//
// `useFoldGlide(ref, open)` is for a component that draws its own fold: `ref`
// is the box that holds the header and what it folds. `glideFold(box, open,
// change)` is for a fold that is changed by hand (the editor's toggles). The
// part that comes and goes is marked `data-fold-body`, or else is not faded.
// A list whose rows are marked `data-flip` slides by itself (lib/flip.ts).

import { useLayoutEffect, useRef, type RefObject } from "react";

import { NEAR, motionKind, slide, slideOf, stopSlide } from "./flip";

/** More things under a fold than this, near the view: they take their places at once. */
const MOST = 160;
/** Things looked at on one level, with those that are hidden: a page may hold thousands under a folded heading. */
const LOOKED = 1500;
/** No slide comes from further than this: a long section only comes in from the edge of the view. */
const FAR = 600;
/** Moves under this many pixels are not worth animating. */
const MIN_MOVE = 2;

/** How things stood before a fold changed. */
export interface Before {
  head: HTMLElement;
  /** Where the header stood in the page, without the slide it may have been in. */
  headTop: number;
  /** What scrolls the fold, if anything does. */
  scroller: HTMLElement | null;
  /** The fold, what is round it and what is next to those, with where each was seen; null when nothing is to slide. */
  seen: Map<HTMLElement, number> | null;
  /** The slides the fold and what is round it were still in. */
  sliding: Map<HTMLElement, number>;
  /** The first thing too far below the view on each level: from there on, what comes into view was on its way already. */
  beyond: Map<number, HTMLElement>;
}

/** An element, or how to find it: one that is drawn anew by the fold is another afterwards. */
type Place = HTMLElement | (() => HTMLElement | null);
const at = (place: Place): HTMLElement | null => (typeof place === "function" ? place() : place);

interface FoldParts {
  /** What stays under the pointer: the fold's button, unless told otherwise. */
  head?: Place | undefined;
  /** What the fold holds, once it is open: `data-fold-body` in the box, unless told otherwise. */
  body?: (() => Iterable<Element>) | undefined;
  /** Its rows slide by themselves (`useFlip`), also when the page could not hold the header. */
  flips?: boolean | undefined;
  /** Only the one half: to hold the header, or to slide what is round the fold. */
  only?: "hold" | "slide" | undefined;
}

/** The same, counting what is round it. */
function slidBy(el: HTMLElement): number {
  let by = 0;
  for (let at: HTMLElement | null = el; at; at = at.parentElement) by += slideOf(at);
  return by;
}

const scrolls = (el: HTMLElement) => el === document.body || el === document.documentElement || el.hasAttribute("data-scroll-root") || (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1);

/** The fold and what is round it, from the inside out, up to the part that scrolls. */
function round(box: HTMLElement): { levels: HTMLElement[]; scroller: HTMLElement | null } {
  const levels: HTMLElement[] = [];
  let el: HTMLElement | null = box;
  for (; el && !scrolls(el); el = el.parentElement) levels.push(el);
  return { levels, scroller: el === document.body ? null : el };
}

/** What stands next to `el` on one side and near the view, nearest first; `far` is told of the first beyond it. */
function* beside(el: HTMLElement, side: "nextElementSibling" | "previousElementSibling", far?: (first: HTMLElement) => void): Generator<[HTMLElement, number]> {
  let looked = 0;
  for (let next = el[side]; next && looked < LOOKED; next = next[side], looked++) {
    if (!(next instanceof HTMLElement)) continue;
    const at = next.getBoundingClientRect();
    if (at.height === 0 && at.width === 0) continue;
    // Beyond the view: nor does anything after it show.
    if (side === "nextElementSibling" ? at.top > window.innerHeight + NEAR : at.bottom < -NEAR) return far?.(next);
    yield [next, at.top];
  }
}

/** How things stand round the fold in `box`, to be read just before it changes. */
export function readFold(box: HTMLElement, head?: HTMLElement): Before {
  const top = head ?? box.querySelector<HTMLElement>("[aria-expanded]") ?? box;
  const { levels, scroller } = round(box);
  const before: Before = { head: top, headTop: top.getBoundingClientRect().top - slidBy(top), scroller, seen: null, sliding: new Map(), beyond: new Map() };
  if (motionKind() !== "slide") return before;
  const seen = new Map<HTMLElement, number>();
  for (const [i, el] of levels.entries()) {
    seen.set(el, el.getBoundingClientRect().top);
    before.sliding.set(el, slideOf(el));
    for (const side of ["nextElementSibling", "previousElementSibling"] as const) {
      for (const [next, at] of beside(el, side, side === "nextElementSibling" ? (first) => before.beyond.set(i, first) : undefined)) {
        if (seen.size >= MOST) return before;
        seen.set(next, at);
      }
    }
  }
  return { ...before, seen };
}

/** Holds the header where it was, as far as the page can be scrolled; what it moved all the same. */
function holdHead({ head, headTop, scroller }: Before): number {
  const moved = () => head.getBoundingClientRect().top - slidBy(head) - headTop;
  const by = moved();
  if (Math.abs(by) < 1 || !scroller) return by;
  scroller.scrollTop += by;
  return moved();
}

const clamp = (n: number) => Math.max(-FAR, Math.min(FAR, n));

/** Slides everything round the fold from where `readFold` saw it to where it stands now, and fades in what it opened.
 * All of it is read first and moved after: on a long page each turn from one to the other costs the browser a look at every block. */
export function glide(box: HTMLElement, before: Before, open: boolean, { body, flips = false, only }: Omit<FoldParts, "head"> = {}): void {
  const { seen, sliding, beyond } = before;
  // Slides that still run end first, so that every place is read as it will be.
  if (seen) for (const el of seen.keys()) stopSlide(el);
  // Drawn anew, or in a tab that is not shown.
  const place = before.head.isConnected ? before.head.getBoundingClientRect() : null;
  if (!box.isConnected || !place || (place.width === 0 && place.height === 0)) return;
  const left = only === "slide" ? 0 : holdHead(before);
  const how = motionKind();
  if (!how || only === "hold") return;
  const parts = open ? opened(box, body) : [];
  const moves = how === "slide" && seen ? movesOf() : null;
  for (const part of parts) slide(part, how === "fade" ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: "0 -4px" }, { opacity: 1, translate: "0 0" }], how);
  if (moves && moves.size <= MOST) for (const [el, dy] of moves) slide(el, [{ translate: `0 ${dy}px` }, { translate: "0 0" }], how);

  function movesOf(): Map<HTMLElement, number> {
    const end = window.innerHeight;
    const moves = new Map<HTMLElement, number>();
    const { levels } = round(box);
    /** How far a thing came that was seen before; undefined when it was not. */
    const came = (el: HTMLElement, now: number) => (seen!.has(el) ? seen!.get(el)! - now : undefined);
    const tops = levels.map((el) => el.getBoundingClientRect().top);
    /** What each level moves by itself, and what it holds with it: only where the page could not hold the header, or while an earlier slide is on. */
    const own = levels.map((el, i) => (sliding.get(el) ?? 0) - (!flips && Math.abs(left) >= MIN_MOVE && Math.abs(came(el, tops[i]!) ?? 0) >= MIN_MOVE ? left : 0));
    /** What the last thing moved by, for those that come in from below the view. */
    let last: number | undefined;
    for (const [i, el] of levels.entries()) {
      const outer = own[i + 1] ?? 0;
      const add = (it: HTMLElement, now: number, dy: number) => {
        const by = clamp(dy - outer);
        if (Math.abs(by) >= MIN_MOVE && (now < end || now + by < end)) moves.set(it, by);
      };
      add(el, tops[i]!, own[i]!);
      for (const [it, now] of beside(el, "previousElementSibling")) add(it, now, came(it, now) ?? (Math.abs(left) >= MIN_MOVE ? own[i]! : outer));
      const first = beyond.get(i);
      const wasBelow = (it: HTMLElement) => first !== undefined && (!first.isConnected || it === first || (first.compareDocumentPosition(it) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
      for (const [it, now] of beside(el, "nextElementSibling")) {
        const dy = came(it, now);
        if (dy !== undefined && Math.abs(dy) >= MIN_MOVE) last = dy;
        if (dy !== undefined || (!open && wasBelow(it))) add(it, now, dy ?? last ?? FAR);
        if (moves.size > MOST) return moves;
      }
    }
    return moves;
  }
}

/** What the fold opened, as far as it shows. */
function opened(box: HTMLElement, body: FoldParts["body"]): HTMLElement[] {
  // The box's own part comes first; those after it belong to folds inside it.
  if (!body) {
    const part = box.querySelector<HTMLElement>("[data-fold-body]");
    return part ? [part] : [];
  }
  const parts: HTMLElement[] = [];
  for (const part of body()) {
    if (!(part instanceof HTMLElement) || parts.length === MOST || part.getBoundingClientRect().top > window.innerHeight) break;
    parts.push(part);
  }
  return parts;
}

/** Does `change`, which folds or unfolds something in `box` there and then, and lets what is under it slide. */
export function glideFold(box: Place, open: boolean, change: () => void, { head, body }: FoldParts = {}): void {
  const was = at(box);
  const before = was?.isConnected ? readFold(was, (head && at(head)) ?? undefined) : null;
  change();
  const now = at(box);
  if (now && before) glide(now, { ...before, head: (head && at(head)) ?? before.head }, open, { body });
}

/** For a `<summary>`: opens and shuts its `<details>` with the slide. What it holds is all after the summary. */
export function glideDetails(event: { currentTarget: HTMLElement; preventDefault(): void }): void {
  const summary = event.currentTarget;
  const details = summary.parentElement;
  if (!(details instanceof HTMLDetailsElement)) return;
  event.preventDefault();
  glideFold(details, !details.open, () => (details.open = !details.open), { head: summary, body: () => [...details.children].slice(1) });
}

/** Lets what is under `box` slide whenever `open` changes, or `stage` (what it holds was read, say). `head` is what stays under the pointer. */
export function useFoldGlide(box: RefObject<HTMLElement | null>, open: boolean, { stage, head, flips, only }: { stage?: unknown; head?: "box" | undefined; flips?: boolean; only?: FoldParts["only"] } = {}): void {
  const last = useRef<{ open: boolean; stage: unknown; opens: boolean; before: Before | null }>({ open, stage, opens: false, before: null });
  // While drawing, the page still shows things as they were.
  if (last.current.open !== open || last.current.stage !== stage) {
    const el = box.current;
    last.current = { open, stage, opens: open && !last.current.open, before: el && readFold(el, head === "box" ? el : undefined) };
  }
  useLayoutEffect(() => {
    const { before } = last.current;
    last.current.before = null;
    if (box.current && before) glide(box.current, before, open, { flips, only, body: last.current.opens ? undefined : () => [] });
  }, [box, open, stage, flips, only]);
}
