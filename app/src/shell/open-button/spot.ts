// Where the open button goes on its thing: over the right end of a row, left
// of what the row can do itself; right after the last line of a link in text;
// in the top right corner of a card. Only the thing it is for is measured.

import { TEXT_LINK } from "./find";

export const HEIGHT = 24;
/** Both parts and the border (open-button.css). */
export const WIDTH = 42;
/** Taller than this is a card and not a row. */
const CARD = 80;
/** Narrower than this is a chip, whose name the button would hide: it goes above. */
const CHIP = 140;
/** A control of the thing's own is no larger than this; a larger one is the thing itself. */
const CONTROL = 48;
const CONTROLS = ".ui-row-actions, .kasten-page-block-open, button, a[href], input, [role='button'], [role='checkbox'], [data-check]";
/** A few neighbours: a long list beside it is not walked. */
const NEAR = 6;

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Spot {
  left: number;
  top: number;
}

const both = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The part of the window `el` can be seen in: inside every box around it that scrolls or cuts. */
function viewOf(el: HTMLElement): Box {
  let view: Box = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (/auto|scroll|hidden|clip/.test(`${style.overflowX} ${style.overflowY}`)) view = both(view, at.getBoundingClientRect());
    if (style.position === "fixed") break;
  }
  return view;
}

/** The small controls in the thing and right beside it, as boxes. Hidden ones count: their room is kept for them. */
function controlsOf(el: HTMLElement): Box[] {
  const beside = el.parentElement && el.parentElement.childElementCount <= NEAR ? [...el.parentElement.children].filter((one) => one !== el) : [];
  const found = [...el.querySelectorAll(CONTROLS), ...beside.flatMap((one) => (one.matches(CONTROLS) ? [one] : [...one.querySelectorAll(CONTROLS)].slice(0, NEAR)))];
  return found.map((one) => ({ own: one.matches(".ui-row-actions"), box: one.getBoundingClientRect() })).filter(({ own, box }) => box.width > 0 && (own || (box.width <= CONTROL && box.height <= CONTROL))).map(({ box }) => box);
}

/** Where the button goes for a thing at `box`, of which `seen` is in sight. */
export function spotIn(box: Box, seen: Box, view: Box, controls: readonly Box[], inText: boolean): Spot | null {
  if (seen.right <= seen.left || seen.bottom <= seen.top) return null;
  const middle = (seen.top + seen.bottom - HEIGHT) / 2;
  if (inText) return { left: Math.min(box.right + 2, view.right - WIDTH), top: middle };
  const width = box.right - box.left;
  if (width < CHIP) {
    const above = seen.top - HEIGHT + 4;
    return { left: Math.max(view.left, seen.right - WIDTH), top: above >= view.top ? above : seen.bottom - 4 };
  }
  const card = box.bottom - box.top > CARD;
  const top = card ? seen.top + 8 : middle;
  let right = seen.right - (card ? 8 : 6);
  // From the right to the left, past each control in the way.
  for (const control of [...controls].sort((a, b) => b.right - a.right)) {
    if (meet(control, { left: right - WIDTH, right, top, bottom: top + HEIGHT })) right = control.left - 4;
  }
  return { left: Math.max(seen.left, right - WIDTH), top };
}

export function spotFor(el: HTMLElement): Spot | null {
  const inText = el.matches(TEXT_LINK) && !el.classList.contains("is-block");
  const box = inText ? [...el.getClientRects()].at(-1) : el.getBoundingClientRect();
  if (!box) return null;
  const view = viewOf(el);
  const spot = spotIn(box, both(box, view), view, inText ? [] : controlsOf(el), inText);
  return spot && { left: Math.round(spot.left), top: Math.round(spot.top) };
}
