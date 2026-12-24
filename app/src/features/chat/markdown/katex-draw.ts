// Draws TeX with KaTeX, the renderer the page editor uses. Only loaded when an
// answer holds math (Math.tsx imports this lazily), so the chat's entry does
// not carry KaTeX or its stylesheet and fonts.

import "katex/dist/katex.min.css";

import { drawTex } from "../../pages/editor/blocks/katex-draw";

/** Draws `tex` into `host` with the same limits as the page editor; says so, gently, when it does not parse. */
export function drawMath(host: HTMLElement, tex: string, display: boolean): void {
  host.classList.toggle("is-error", !drawTex(host, tex, display));
}
