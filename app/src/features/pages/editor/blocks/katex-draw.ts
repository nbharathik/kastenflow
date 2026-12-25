// Draws TeX with KaTeX, for the page editor and for the chat: both load this,
// with KaTeX's stylesheet and fonts, when there is a formula to draw. TeX
// anyone may have written can be nested so deep that KaTeX runs out of room
// reading it, or that KaTeX reads it and the browser runs out of room laying
// it out, which takes the whole window with it. Both are shown as they are
// written instead.

import "katex/dist/katex.min.css";

import katex from "katex";

import { KATEX } from "./katex-limits";

/** The most elements inside one another in a formula. A formula people write stays far under it;
 * at about 850 a browser's layout runs out of room and the window is gone. */
const MAX_NESTING = 240;

/** Whether the elements under `root` nest deeper than `most`, without recursion of its own. */
function deeperThan(root: Element, most: number): boolean {
  let depth = 0;
  for (let at: Element | null = root; at; ) {
    if (at.firstElementChild) {
      if (++depth > most) return true;
      at = at.firstElementChild;
      continue;
    }
    while (at !== root && !at.nextElementSibling) {
      at = at.parentElement!;
      depth--;
    }
    at = at === root ? null : at.nextElementSibling;
  }
  return false;
}

/** Draws `tex` into `host`. Whether it could be drawn as meant: if not, KaTeX
 * shows what is wrong with it, or it stands there as it is written. */
export function drawTex(host: HTMLElement, tex: string, displayMode: boolean): boolean {
  for (const throwOnError of [true, false]) {
    // Made beside the page first: nothing is laid out before its depth is known.
    const made = document.createElement("span");
    try {
      katex.render(tex, made, { ...KATEX, displayMode, throwOnError });
    } catch {
      continue;
    }
    if (deeperThan(made, MAX_NESTING)) break;
    host.replaceChildren(...made.childNodes);
    return throwOnError;
  }
  host.textContent = tex;
  return false;
}
