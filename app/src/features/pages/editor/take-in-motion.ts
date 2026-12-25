// How another version of a page comes into view while someone looks at it:
// what they look at stays where it is, blocks that moved glide to their new
// place, those that went fade, and what is new fades in (fresh-words.ts). The
// document is changed at once; only its picture takes a moment.

import type { Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { motionMs } from "../../../lib/motion";
import { FRESH_MS, showFresh } from "./fresh-words";
import { isLeft } from "./leaving";

/** Who a change comes from. */
export interface Writer {
  name: string;
  hue: number;
}

const GLIDE_MS = 200;
const FADE_MS = 90;
/** Blocks drawn just outside the view are followed too: they may glide into it. */
const NEAR = 200;
/** More blocks than this in view take their places at once. */
const MOST = 80;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";

/** The stretches of `tr`'s document that are new in it. */
function freshRanges(tr: Transaction): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  tr.mapping.maps.forEach((map, i) => {
    const later = tr.mapping.slice(i + 1);
    map.forEach((_from, _to, from, to) => {
      const range = { from: later.map(from, 1), to: later.map(to, -1) };
      if (range.to > range.from) out.push(range);
    });
  });
  return out.sort((a, b) => a.from - b.from);
}

const scrollerOf = (view: EditorView) => view.dom.closest<HTMLElement>(".kasten-page-main");

/** Around the editor: what is put here is no part of the document. */
const roomOf = (view: EditorView) => view.dom.closest<HTMLElement>(".kasten-page-editor");

/** The page's blocks in or near the view, with where they stand. */
function inView(view: EditorView): Map<HTMLElement, DOMRect> {
  const found = new Map<HTMLElement, DOMRect>();
  const blocks = view.dom.children;
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (blocks[middle]!.getBoundingClientRect().bottom < -NEAR) low = middle + 1;
    else high = middle;
  }
  for (let i = low; i < blocks.length; i++) {
    const at = blocks[i]!.getBoundingClientRect();
    if (at.top > window.innerHeight + NEAR) break;
    found.set(blocks[i] as HTMLElement, at);
  }
  return found;
}

/** What is to stay where it is: the block with the caret when it is in view, else the first one in view that is still there. */
function anchor(view: EditorView, before: ReadonlyMap<HTMLElement, DOMRect>, top: number): HTMLElement | null {
  if (view.hasFocus()) {
    const { node } = view.domAtPos(view.state.selection.head);
    for (const [block, at] of before) if (block.contains(node) && at.bottom > top && at.top < window.innerHeight) return block;
  }
  for (const [block, at] of before) if (block.isConnected && at.bottom > top) return block;
  return null;
}

/** Leaves a picture of the blocks that went, to fade where they stood. */
function fadeOut(view: EditorView, gone: readonly (readonly [HTMLElement, DOMRect])[]): void {
  const room = roomOf(view);
  if (!room || gone.length === 0) return;
  const layer = document.createElement("div");
  layer.className = "kasten-live-gone milkdown";
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  const page = document.createElement("div");
  page.className = "ProseMirror";
  const at = room.getBoundingClientRect();
  for (const [block, was] of gone) {
    const picture = block.cloneNode(true) as HTMLElement;
    Object.assign(picture.style, { position: "absolute", margin: "0", top: `${was.top - at.top}px`, left: `${was.left - at.left}px`, width: `${was.width}px` });
    page.append(picture);
  }
  layer.append(page);
  room.append(layer);
  layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: GLIDE_MS, easing: EASE, fill: "forwards" }).finished.then(
    () => layer.remove(),
    () => layer.remove(),
  );
}

/** "Claude is editing" beside the first block in view that changed. */
function tag(view: EditorView, { name, hue }: Writer): void {
  const room = roomOf(view);
  const block = [...view.dom.querySelectorAll<HTMLElement>(":scope > .kasten-live-block")].find((one) => {
    const at = one.getBoundingClientRect();
    return at.bottom > 0 && at.top < window.innerHeight;
  });
  if (!room || !block) return;
  const el = document.createElement("span");
  el.className = "kasten-live-tag";
  el.setAttribute("aria-hidden", "true");
  el.textContent = `${name} is editing`;
  el.style.setProperty("--live-hue", String(hue));
  el.style.top = `${block.getBoundingClientRect().top - room.getBoundingClientRect().top}px`;
  room.append(el);
  // In a narrow margin the name alone says it.
  const left = room.getBoundingClientRect().left - (scrollerOf(view)?.getBoundingClientRect().left ?? 0);
  if (el.offsetWidth + 24 > left) el.textContent = name;
  el.style.maxWidth = `${Math.max(40, left - 24)}px`;
  setTimeout(() => el.remove(), FRESH_MS);
}

const ending = new WeakMap<EditorView, ReturnType<typeof setTimeout>>();

/** Gives `tr` to the editor so that the person sees what happens and loses nothing from view. */
export function showTaken(view: EditorView, tr: Transaction, by: Promise<Writer | null>): void {
  const scroller = scrollerOf(view);
  const shown = view.dom.getClientRects().length > 0;
  if (!shown) return view.dispatch(tr);
  const before = inView(view);
  const top = scroller?.getBoundingClientRect().top ?? 0;
  const ranges = freshRanges(tr);
  view.dispatch(tr);
  const hold = anchor(view, before, top);
  let scrolled = 0;
  if (scroller && hold && scroller.scrollTop > 0) {
    const was = scroller.scrollTop;
    scroller.scrollTop += hold.getBoundingClientRect().top - before.get(hold)!.top;
    scrolled = scroller.scrollTop - was;
  }
  showFresh(view, { ranges });
  const still = motionMs(1) === 0;
  if (typeof view.dom.animate === "function" && before.size <= MOST) {
    const gone = [...before].filter(([block]) => !block.isConnected);
    if (!still) {
      // The layer scrolls with the page: what it shows stays where it was seen.
      fadeOut(view, gone);
      for (const [block, was] of before) {
        if (!block.isConnected) continue;
        const by = was.top - block.getBoundingClientRect().top;
        if (Math.abs(by) >= 2) block.animate([{ translate: `0 ${by}px` }, { translate: "0 0" }], { duration: GLIDE_MS, easing: EASE });
      }
    } else if (document.documentElement.dataset.motionReduced !== undefined && scrolled === 0) {
      view.dom.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: FADE_MS });
    }
  }
  clearTimeout(ending.get(view));
  ending.set(
    view,
    setTimeout(() => {
      if (isLeft(view)) return;
      roomOf(view)?.classList.remove("is-written-by");
      showFresh(view, null);
    }, FRESH_MS),
  );
  void by.then((writer) => {
    if (!writer || isLeft(view)) return;
    const room = roomOf(view);
    room?.style.setProperty("--live-hue", String(writer.hue));
    room?.classList.add("is-written-by");
    tag(view, writer);
  });
}
