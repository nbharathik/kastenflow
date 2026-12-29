// Formulas as MathML, which a browser draws by itself: KaTeX's own drawing
// needs a style on every part, and a published page may hold none.

import katex from "katex";

import { escapeHtml } from "@kastenflow/web-viewer/render";

import { KATEX } from "../../pages/editor/blocks/katex-limits";

/** Elements inside one another beyond this are too much for a browser's layout. */
const DEEPEST = 200;

function tooDeep(html: string): boolean {
  let depth = 0;
  for (const [tag] of html.matchAll(/<\/?[a-z][^>]*>/gi)) {
    if (tag.startsWith("</")) depth--;
    else if (!tag.endsWith("/>") && ++depth > DEEPEST) return true;
  }
  return false;
}

/** `tex` as MathML; as it is written when KaTeX cannot read it. */
export function mathml(tex: string, display: boolean): string {
  try {
    const drawn = katex.renderToString(tex, { ...KATEX, output: "mathml", displayMode: display, throwOnError: true });
    // In KaTeX's output a quote in a text is always escaped, so this only finds attributes. The TeX itself stays out: it may hold a comment.
    const math = drawn.replace(/ style="[^"]*"/g, "").replace(/<annotation[\s\S]*?<\/annotation>/g, "");
    if (!tooDeep(math)) return math;
  } catch {
    // Shown as it is written, below.
  }
  return `<code>${escapeHtml(tex)}</code>`;
}
