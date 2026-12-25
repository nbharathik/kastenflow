// KaTeX, in a part of its own (see Formula.tsx). It builds elements, not a
// text of HTML, and is told to trust nothing a formula asks for.

import katex from "katex";

import { commandsText, definitions } from "./maths";
import "katex/dist/katex.min.css";

/** The commands as KaTeX keeps them; a line it cannot read is left out, and the others still work. */
export function macrosOf(file: string): Record<string, string> {
  const macros: Record<string, string> = {};
  for (const piece of definitions(file)) {
    const kept = { ...macros };
    try {
      katex.renderToString(`${piece}\n`, { strict: "ignore", maxExpand: 500, macros: kept });
      Object.assign(macros, kept);
    } catch {
      // The app names the line and what is wrong with it.
    }
  }
  return macros;
}

let from = "";
let own: Record<string, string> = {};

/** The commands of now, read once each time they change. */
function ownMacros(): Record<string, string> {
  if (from !== commandsText()) own = macrosOf((from = commandsText()));
  return own;
}

/** Draws `tex` into `place`; false when it cannot be read. */
export function draw(tex: string, place: HTMLElement, display: boolean): boolean {
  // A formula that defines for itself what the person's own commands define too is drawn without them.
  for (const macros of [{ ...ownMacros() }, {}]) {
    try {
      katex.render(tex, place, { displayMode: display, trust: false, strict: "ignore", maxSize: 20, maxExpand: 500, throwOnError: true, macros });
      return true;
    } catch {
      place.replaceChildren();
    }
  }
  return false;
}
