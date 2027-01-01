// Where the open button goes on its thing, so that it never lies on words: in
// a link in text, in the place of its icon; on a row, and on a link that has a
// line to itself, in the free place furthest to the right, since the icon there
// is the box to pick it; on a card, at the end of its title's line; after what
// is too short for it and says so (`data-open-after`), such as a timeline's bar
// of a few days, which keeps the place free. A name
// that fills the line is cut a little earlier while the button is there. Where
// there is no place there is no button: the right-click menu has every way to
// open it. Only the thing it is for is measured.

import { TEXT_LINK } from "./find";
import { wordsOf, type Word } from "./words";

/** The button in a row and on a card (open-button.css), and in a line of text. */
export const SIZE = 24;
export const SMALL = 20;
/** Air between the button and what stands beside it. */
const GAP = 4;
/** Taller than this is a card and not a row. */
const CARD = 80;
/** Narrower than this is a chip, which has no place for it. */
const CHIP = 140;
/** What keeps a place for the button behind it. */
const AFTER = "[data-open-after]";
/** What stays to be read of a name that makes room. */
const NAME = 72;
/** The letters of a line end a little inside its box, so a box may lie this far over it. */
const AIR = 3;
/** A few neighbours may lie over it: a long list beside it is not walked. */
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
  size: number;
  /** The name that is cut earlier, and by how much. */
  room?: { el: HTMLElement; width: number };
  /** The icon it takes the place of. */
  icon?: HTMLElement;
}

const both = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
const inside = (a: Box, b: Box) => a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;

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

/** The line the button stands on: the middle of what has one line, else the line of the title. */
function lineOf(words: readonly Word[], box: Box): number {
  const read = words.filter((word) => word.text);
  const above = read.reduce<Word | null>((top, word) => (top === null || word.top < top.top ? word : top), null);
  if (!above || read.every((word) => word.top < above.bottom - 2)) return (box.top + box.bottom) / 2;
  const title = read.filter((word) => word.strong).reduce<Word | null>((top, word) => (top === null || word.top < top.top ? word : top), null) ?? above;
  return (title.top + title.bottom) / 2;
}

/** The place on a row or a card at `box`, of which `seen` is in sight, among its `words`; null where there is none. */
export function placeIn(words: readonly Word[], box: Box, seen: Box): Spot | null {
  const card = box.bottom - box.top > CARD;
  const top = lineOf(words, box) - SIZE / 2;
  const edge = seen.right - (card ? 2 * GAP : GAP);
  const on = words.filter((word) => word.top < top + SIZE - AIR && word.bottom > top + AIR).sort((a, b) => b.right - a.right);
  const at = (right: number): Spot | null => {
    const spot = { left: right - SIZE, top, size: SIZE };
    return inside({ ...spot, right, bottom: top + SIZE }, seen) ? spot : null;
  };
  if (on.length === 0) return at(edge);
  let right = edge;
  for (const word of on) {
    if (word.right + GAP <= right - SIZE) return at(right);
    right = Math.min(right, word.left - GAP);
  }
  // The widest name gives way, up to what stands right of it.
  const name = on.filter((word) => word.name).sort((a, b) => b.name!.right - b.name!.left - (a.name!.right - a.name!.left))[0]?.name;
  if (!name) return null;
  const others = on.filter((word) => word.name?.el !== name.el);
  const end = Math.min(edge, name.right, ...others.filter((word) => word.left > name.left + NAME).map((word) => word.left - GAP));
  if (end - SIZE - GAP - name.left < NAME) return null;
  const spot = at(end);
  return spot && { ...spot, room: { el: name.el, width: Math.ceil(name.right - end + SIZE + GAP) } };
}

export function spotFor(el: HTMLElement): Spot | null {
  const view = viewOf(el);
  if (el.matches(TEXT_LINK) && !el.classList.contains("is-block")) {
    const icon = el.querySelector<HTMLElement>(".kasten-mention-icon");
    const box = icon?.getBoundingClientRect();
    if (!icon || !box || box.width === 0 || !inside(box, view)) return null;
    return { left: Math.round((box.left + box.right - SMALL) / 2), top: Math.round((box.top + box.bottom - SMALL) / 2), size: SMALL, icon };
  }
  const after = (el.matches(AFTER) ? el : el.querySelector(AFTER))?.getBoundingClientRect();
  if (after) {
    const spot = { left: Math.round(after.right + GAP), top: Math.round((after.top + after.bottom - SIZE) / 2), size: SIZE };
    return inside({ ...spot, right: spot.left + SIZE, bottom: spot.top + SIZE }, view) ? spot : null;
  }
  const box = el.getBoundingClientRect();
  if (box.width < CHIP || box.height < SIZE) return null;
  const seen = both(box, view);
  const beside = el.parentElement && el.parentElement.childElementCount <= NEAR ? [...el.parentElement.children].filter((one) => one !== el) : [];
  const words = [el, ...beside].flatMap((one) => wordsOf(one)).filter((word) => word.left < box.right && word.right > box.left && word.top < box.bottom && word.bottom > box.top);
  const spot = placeIn(words, box, seen);
  return spot && { ...spot, left: Math.round(spot.left), top: Math.round(spot.top) };
}
