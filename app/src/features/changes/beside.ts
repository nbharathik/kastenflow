// Puts something beside a change: in the margin to the right of the text when
// there is room for it, else at the right end just under the first line. It
// takes no room of its own, so the text never moves for it.

import { el } from "../pages/editor/ui/dom";

const GAP = 12;
const EDGE = 8;

/** Where the page ends to the right: whatever clips it. */
function edgeOf(anchor: HTMLElement): HTMLElement {
  let edge = anchor.parentElement;
  while (edge && getComputedStyle(edge).overflowX === "visible") edge = edge.parentElement;
  return edge ?? document.documentElement;
}

const LINES = "p, h1, h2, h3, h4, h5, h6, pre, .kasten-toggle-title";

/** The first line of the change that shows. It need not be right after the anchor: a new item stands in its list, which ends before it. */
function firstLine(anchor: HTMLElement): HTMLElement | null {
  const block = anchor.closest(".ProseMirror")?.querySelector<HTMLElement>(`[data-change="${anchor.dataset.beside}"]`);
  if (!block || block.matches(LINES)) return block ?? null;
  return [...block.querySelectorAll<HTMLElement>(LINES)].find((line) => line.getClientRects().length > 0) ?? block;
}

/** Where what stands beside a change goes, and whether that is the margin. */
function measured(anchor: HTMLElement): (() => void) | null {
  const content = anchor.firstElementChild as HTMLElement | null;
  const line = firstLine(anchor);
  if (!content || !line || anchor.getClientRects().length === 0) return null;
  const own = anchor.getBoundingClientRect();
  const style = getComputedStyle(line);
  const height = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.5 || 24;
  const top = line.getBoundingClientRect().top - own.top + (Number.parseFloat(style.paddingTop) || 0);
  const { width, height: tall } = content.getBoundingClientRect();
  const fits = width <= edgeOf(anchor).getBoundingClientRect().right - own.right - GAP - EDGE;
  return () => {
    content.classList.toggle("is-in-margin", fits);
    content.style.top = `${Math.round(fits ? top + (height - tall) / 2 : top + height)}px`;
  };
}

const anchors = new Set<HTMLElement>();

/** Measures all of them first and then moves them, so the page is laid out once. */
function alignAll(): void {
  for (const anchor of anchors) if (!anchor.isConnected) anchors.delete(anchor);
  for (const move of [...anchors].map(measured)) move?.();
}

const watched = new WeakSet<Element>();
const sizes =
  typeof ResizeObserver === "undefined"
    ? null
    : new ResizeObserver((entries) => {
        for (const { target } of entries) {
          if (target.isConnected) continue;
          sizes!.unobserve(target);
          watched.delete(target);
        }
        soon();
      });

let asked = false;
function soon(): void {
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => {
    asked = false;
    for (const anchor of anchors) {
      if (!anchor.isConnected) continue;
      // The column, what clips the page, and the thing itself: each can change alone.
      for (const one of [anchor, edgeOf(anchor), anchor.firstElementChild]) {
        if (!one || watched.has(one)) continue;
        watched.add(one);
        sizes?.observe(one);
      }
    }
    alignAll();
  });
}

/** The change the pointer is on, and the one the person stepped to. */
const near: { pointed: string | null; current: string | null } = { pointed: null, current: null };

/** Without a margin the tools stand over the text, so only those of the change that is meant show. */
function showNear(what: Partial<typeof near>): void {
  Object.assign(near, what);
  for (const anchor of anchors) {
    const id = anchor.dataset.beside!;
    anchor.firstElementChild?.classList.toggle("is-near", id === near.pointed || id === near.current);
  }
}

/** Says which change the person stepped to. */
export const currentBeside = (id: string): void => showNear({ current: id });

let following = false;
function followPointer(): void {
  if (following) return;
  following = true;
  document.addEventListener(
    "pointerover",
    (event) => {
      const at = (event.target as Element | null)?.closest?.<HTMLElement>("[data-change], [data-beside]");
      const id = at?.dataset.change ?? at?.dataset.beside ?? null;
      if (id !== near.pointed) showNear({ pointed: id });
    },
    { passive: true },
  );
}

/** The anchor before a change's first block, with `content` beside it. */
export function besideAnchor(content: HTMLElement, change: string): HTMLElement {
  const anchor = el("div", "changes-beside");
  anchor.contentEditable = "false";
  anchor.dataset.beside = change;
  content.classList.add("changes-beside-content");
  anchor.append(content);
  content.classList.toggle("is-near", change === near.current);
  anchors.add(anchor);
  followPointer();
  soon();
  return anchor;
}
