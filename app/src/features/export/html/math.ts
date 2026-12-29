// Formulas as KaTeX draws them, with its rules and the fonts they use as data. Loaded only for a page that holds a formula.

import "katex/dist/katex.min.css";

import { katexStyles } from "@kasten-slides/react/export-kit";
import { escapeHtml } from "@kastenflow/web-viewer/render";

import { ensureMathCommands } from "../../maths/commands";
import { drawTex } from "../../pages/editor/blocks/katex-draw";

/** The width of the text on the narrower sheet, in CSS pixels. */
const SHEET = 658;

/** Fetches the person's own maths commands, and the fonts a formula is measured with. One that does not come leaves the measure a little off, and nothing else. */
export const readyToMeasure = async (): Promise<void> => {
  await ensureMathCommands();
  await Promise.all(["16px KaTeX_Main", "italic 16px KaTeX_Math"].map((font) => document.fonts?.load(font).catch(() => []))); // See above.
};

/** How much smaller a formula has to be to fit on a sheet, where nothing scrolls: 1 when it does as it is. */
function fitOf(host: HTMLElement): number {
  const box = document.createElement("div");
  box.style.cssText = `position:fixed;left:-20000px;top:0;visibility:hidden;width:${SHEET}px;font-size:15px`;
  box.append(host);
  document.body.append(box);
  const wide = host.querySelector(".katex-html")?.scrollWidth ?? 0;
  box.remove();
  return wide > SHEET ? Math.max(0.3, Math.floor((SHEET / wide) * 98) / 100) : 1;
}

/** Draws `tex`; one KaTeX cannot read stands as it is written. */
export function mathHtml(tex: string, display: boolean): string {
  const host = document.createElement("span");
  if (!drawTex(host, tex, display)) return `<code>${escapeHtml(tex)}</code>`;
  const html = host.innerHTML;
  const fit = display ? fitOf(host) : 1;
  return fit < 1 ? `<div class="fit" style="--fit:${fit}">${html}</div>` : html;
}

/** The style the formulas in `html` need. Without KaTeX's own, the browser draws the MathML that is in each of them. */
export async function mathCss(html: string): Promise<string> {
  return (await katexStyles(html)) ?? ".katex-html{display:none}";
}
