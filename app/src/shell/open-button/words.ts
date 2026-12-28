// What can be read or pressed on a thing, as boxes: its words line by line, as
// far as they show, its small pictures and its controls, also those that show
// only later, because their room is kept.

import type { Box } from "./spot";

export interface Word extends Box {
  /** Words, and not a picture or a control. */
  text?: boolean;
  /** Heavier than the rest, as a title is. */
  strong?: boolean;
  /** The name it belongs to that ends in "…" where it has no room, so it can make some. */
  name?: { el: HTMLElement; left: number; right: number };
}

/** A look at more than this is no list row any more. */
const MOST = 300;
/** A picture larger than this is the thing itself, and the button may lie on it. */
const PICTURE = 48;
const PICTURES = "svg, img, canvas, video, iframe, input, [role='checkbox'], .ui-row-actions, .ui-card-more";

interface Around {
  /** Where its words can be seen. */
  cut: Box | null;
  name: Word["name"];
  strong: boolean;
  /** Not what the thing is called: a look at what is in it. */
  quiet: boolean;
}

const EVERYWHERE: Around = { cut: null, name: undefined, strong: false, quiet: false };
const within = (box: Box, cut: Box | null): Box => (cut ? { left: Math.max(box.left, cut.left), top: Math.max(box.top, cut.top), right: Math.min(box.right, cut.right), bottom: Math.min(box.bottom, cut.bottom) } : box);

export function wordsOf(root: Element): Word[] {
  const found: Word[] = [];
  const range = document.createRange();
  let looks = 0;
  const keep = (box: Box, more: Partial<Word> = {}) => {
    if (box.right - box.left > 1 && box.bottom - box.top > 1) found.push({ left: box.left, top: box.top, right: box.right, bottom: box.bottom, ...more });
  };
  const walk = (el: Element, outer: Around) => {
    if (++looks > MOST) return;
    const box = el.getBoundingClientRect();
    if (el.matches(PICTURES)) {
      if (box.width <= PICTURE || box.height <= PICTURE || el.matches(".ui-row-actions, .ui-card-more")) keep(within(box, outer.cut));
      return;
    }
    const style = getComputedStyle(el);
    if (style.display === "none") return;
    const cuts = style.overflowX !== "visible" || style.overflowY !== "visible";
    const names = cuts && style.textOverflow === "ellipsis" && style.whiteSpace !== "normal" && el instanceof HTMLElement;
    const around: Around = {
      cut: cuts ? within(box, outer.cut) : outer.cut,
      name: names ? { el, left: box.left, right: box.right } : outer.name,
      strong: Number(style.fontWeight) >= 500,
      quiet: outer.quiet || el.getAttribute("aria-hidden") === "true",
    };
    for (const child of el.childNodes) {
      if (child instanceof Element) walk(child, around);
      else if (child instanceof Text && child.data.trim() !== "") {
        range.selectNodeContents(child);
        for (const line of range.getClientRects()) keep(within(line, around.cut), { text: true, strong: around.strong && !around.quiet, name: around.name });
      }
    }
  };
  walk(root, EVERYWHERE);
  return found;
}
