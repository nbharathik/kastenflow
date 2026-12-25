// Formulas for one file: KaTeX reads each once, and it is loaded only for pages that hold any.

import { KATEX } from "../../pages/editor/blocks/katex-limits";
import { ommlOf, UNKNOWN } from "./omml";
import { el } from "./xml";

export type Formulas = (tex: string, display: boolean) => string | null;

export async function formulas(): Promise<Formulas> {
  const { default: katex } = await import("katex");
  const known = new Map<string, string | null>();
  return (tex, display) => {
    const key = `${display ? 1 : 0}${tex}`;
    let made = known.get(key);
    if (made === undefined) {
      made = null;
      try {
        made = ommlOf(katex.renderToString(tex, { ...KATEX, output: "mathml", displayMode: display, throwOnError: false, errorColor: UNKNOWN }));
      } catch {
        // TeX nested so deep that KaTeX runs out of room: it is written as it stands.
      }
      known.set(key, made);
    }
    if (made === null) return null;
    const formula = el("m:oMath", null, made);
    return display ? el("m:oMathPara", null, formula) : formula;
  };
}
