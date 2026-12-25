// The mark beside a block of a talk: a small speaker in the margin. It is a
// button, and a press of it takes the block to the other side.

import { Decoration, type EditorView } from "@milkdown/kit/prose/view";

import { editorKeys } from "../../../shortcuts/editor-keys";
import { el } from "../ui/dom";
import { flipAt } from "./flip";

const SVG = "http://www.w3.org/2000/svg";
/** Lucide's "volume-1" (ISC licence, ui/LICENSE-lucide.txt). Drawn here, so that the window's start does not carry it. */
const LINES = ["M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z", "M16 9a5 5 0 0 1 0 6"];

export const TALK_KEY = "Ctrl+Shift+M";

let drawing: SVGSVGElement | null = null;

function speaker(): SVGSVGElement {
  if (!drawing) {
    drawing = document.createElementNS(SVG, "svg");
    for (const [name, value] of Object.entries({ viewBox: "0 0 24 24", width: "14", height: "14", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) drawing.setAttribute(name, value);
    for (const line of LINES) {
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", line);
      drawing.append(path);
    }
  }
  return drawing.cloneNode(true) as SVGSVGElement;
}

/** What the mark of a block says. */
export const markLabel = (said: boolean): string => (said ? "Said, not shown. Show it on the slide" : "On the slide. Say it instead");

function button(view: EditorView, getPos: () => number | undefined, said: boolean, why: string): HTMLElement {
  const mark = el("button", `kasten-talk-mark${said ? " is-said" : ""}`, { type: "button", tabIndex: -1 });
  if (why) mark.dataset.why = why;
  mark.setAttribute("aria-label", markLabel(said));
  mark.title = `${markLabel(said)} (${editorKeys(TALK_KEY)})`;
  mark.append(speaker());
  // The caret and what is selected stay where they are.
  for (const press of ["pointerdown", "mousedown"]) {
    mark.addEventListener(press, (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }
  mark.addEventListener("click", (event) => {
    event.preventDefault();
    const pos = getPos();
    if (pos !== undefined) flipAt(view, pos);
  });
  return mark;
}

/** The mark of the block that starts at `pos`. */
export function markOf(pos: number, said: boolean, spec: { talk: string; why?: string }): Decoration {
  const why = spec.why ?? "";
  return Decoration.widget(pos, (view, getPos) => button(view, getPos, said, why), {
    ...spec,
    side: -1,
    key: `talk:${said ? "said" : "shown"}:${why}`,
    stopEvent: () => true,
    ignoreSelection: true,
  });
}
