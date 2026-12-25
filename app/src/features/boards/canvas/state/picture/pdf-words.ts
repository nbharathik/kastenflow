// The words of a drawn picture and where they stand, for the PDF: read from
// the drawing itself, so what can be selected is what is seen.

import { sizeOfSvg } from "../../../../diagrams/picture";
import type { PdfWords } from "./pdf";
import { measurer, type Measure } from "./words";

/** `scale`: points for each of the board's pixels. */
export function wordsOf(svg: string, scale: number, measure: Measure = measurer()): PdfWords[] {
  const drawing = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  const [left = 0, top = 0] = (drawing.getAttribute("viewBox") ?? "").split(" ").map(Number);
  const height = sizeOfSvg(svg)?.h ?? 0;
  return [...drawing.querySelectorAll("text")].map((el) => {
    const at = (name: string) => Number(el.getAttribute(name));
    const text = el.textContent ?? "";
    const size = at("font-size");
    const width = measure(text, size, el.hasAttribute("font-weight"));
    const start = at("x") - (el.getAttribute("text-anchor") === "middle" ? width / 2 : 0);
    return { text, x: (start - left) * scale, y: (top + height - at("y")) * scale, size: size * scale, width: width * scale };
  });
}
