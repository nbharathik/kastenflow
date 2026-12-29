// Draws TeX with KaTeX, for the page editor and for the chat: both load this,
// with KaTeX's stylesheet and fonts, when there is a formula to draw. TeX
// anyone may have written can be nested so deep that KaTeX runs out of room
// reading it, or that KaTeX reads it and the browser runs out of room laying
// it out, which takes the whole window with it. Both are shown as they are
// written instead.

import "katex/dist/katex.min.css";

import { hasMathMacros, mathMacros } from "@kasten-slides/animation/maths";
import katex from "katex";

import { ensureMathCommands } from "../../../maths/commands";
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
  void ensureMathCommands();
  const own = hasMathMacros();
  // With the person's own commands first; a formula that defines one of them for itself is drawn without them.
  const tries = [{ throwOnError: true, macros: own }, ...(own ? [{ throwOnError: true, macros: false }] : []), { throwOnError: false, macros: own }];
  for (const { throwOnError, macros } of tries) {
    // Made beside the page first: nothing is laid out before its depth is known.
    const made = document.createElement("span");
    try {
      katex.render(tex, made, { ...KATEX, displayMode, throwOnError, macros: macros ? mathMacros() : {} });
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
