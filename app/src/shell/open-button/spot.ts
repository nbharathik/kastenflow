// Where the open button goes: at the left of the name, in the place of the
// icon that stands there, the same on a link, a row, a card, a tile and a
// timeline's bar. So it never lies on words and nothing moves for it. Where a
// name has no icon there is no button, nor where a control stands in its place
// (a to-do's box, the boxes of links or rows being picked): the right-click
// menu has every way to open it. Only the thing it is for is measured.

import { TEXT_LINK } from "./find";

/** The button beside a name, and where the name leaves it less room or stands in a line of text. */
export const SIZE = 24;
export const SMALL = 20;
/** A picture larger than this is the thing itself, and not its icon; one smaller is a dot. */
const LARGEST = 32;
const SMALLEST = 8;
/** An icon stands no farther from its name. */
const NEAR = 24;
/** A look at more than this is no row or card any more. */
const MOST = 400;

const PICTURES = "svg, img, .kasten-glyph";
const CONTROLS = "button, a[href], input, select, textarea, [role='button'], [role='checkbox'], [role='switch'], [role='menuitem']";
/** Not what the thing is called: a look at what is in it, or words for a screen reader alone. */
const QUIET = "[aria-hidden='true'], .sr-only";

type Picture = HTMLElement | SVGElement;

export interface Spot {
  left: number;
  top: number;
  size: number;
  /** The icon it takes the place of. */
  icon: Picture;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const middle = (box: Box) => (box.top + box.bottom) / 2;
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

/** The first line of the thing's name, and the small pictures before it: the name is the first words that are heavier than the rest, as a title is, else the first of all. */
function nameOf(el: HTMLElement): { text: Text; line: Box; before: Picture[] } | null {
  const pictures: Picture[] = [];
  let found: { text: Text; line: Box; before: Picture[] } | null = null;
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) =>
    // What is in a picture is not looked at, nor words that are not the name's.
    node.parentElement !== el && node.parentElement?.closest(PICTURES) && el.contains(node.parentElement.closest(PICTURES)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  );
  for (let node = walker.nextNode(), looks = 0; node && looks < MOST; node = walker.nextNode(), looks++) {
    if (node instanceof Element) {
      if (node.matches(PICTURES)) pictures.push(node as Picture);
      continue;
    }
    if (!(node instanceof Text) || node.data.trim() === "") continue;
    const box = node.parentElement!;
    const quiet = box.closest(QUIET);
    if (quiet && el.contains(quiet)) continue;
    const strong = Number(getComputedStyle(box).fontWeight) >= 500;
    if (found && !strong) continue;
    range.selectNodeContents(node);
    const line = [...range.getClientRects()].find((one) => one.width > 1 && one.height > 1);
    if (!line) continue;
    found = { text: node, line, before: [...pictures] };
    if (strong) break;
  }
  return found;
}

/** The icon at the left of the thing's name, and the room from its middle to the name. */
function iconOf(el: HTMLElement): { icon: Picture; room: number } | null {
  if (el.matches(TEXT_LINK)) {
    const icon = el.querySelector<HTMLElement>(".kasten-mention-icon");
    return icon && !icon.matches(CONTROLS) && icon.getBoundingClientRect().width > 0 ? { icon, room: 0 } : null;
  }
  const name = nameOf(el);
  if (!name) return null;
  const { text, line, before } = name;
  for (const icon of before.reverse()) {
    const box = icon.getBoundingClientRect();
    if (box.width < SMALLEST || box.width > LARGEST || box.height > LARGEST) continue;
    if (Math.abs(middle(box) - middle(line)) > line.bottom - line.top) continue;
    if (box.right > line.left + 2 || line.left - box.right > NEAR) continue;
    // A picture in a control of its own, such as a to-do's mark, is that control.
    const control = icon.closest(CONTROLS);
    if (control && el.contains(control) && !control.contains(text)) return null;
    return { icon, room: line.left - (box.left + box.right) / 2 };
  }
  return null;
}

export function spotFor(el: HTMLElement): Spot | null {
  const at = iconOf(el);
  if (!at) return null;
  const { icon, room } = at;
  const box = icon.getBoundingClientRect();
  const view = viewOf(el);
  for (const size of room >= SIZE / 2 ? [SIZE, SMALL] : [SMALL]) {
    const left = Math.round((box.left + box.right - size) / 2);
    const top = Math.round((box.top + box.bottom - size) / 2);
    if (inside({ left, top, right: left + size, bottom: top + size }, view)) return { left, top, size, icon };
  }
  return null;
}
