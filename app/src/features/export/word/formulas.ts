// Formulas for one file: KaTeX reads each once, and it is loaded only for pages that hold any.

import { mathMacros } from "@kasten-slides/animation/maths";

import { ensureMathCommands } from "../../maths/commands";
import { KATEX } from "../../pages/editor/blocks/katex-limits";
import { ommlOf, UNKNOWN } from "./omml";
import { el } from "./xml";

export type Formulas = (tex: string, display: boolean) => string | null;

export async function formulas(): Promise<Formulas> {
  const { default: katex } = await import("katex");
  await ensureMathCommands();
  const known = new Map<string, string | null>();
  return (tex, display) => {
    const key = `${display ? 1 : 0}${tex}`;
    let made = known.get(key);
    if (made === undefined) {
      const drawn = (macros: ReturnType<typeof mathMacros>, throwOnError: boolean): string | null => {
        try {
          return ommlOf(katex.renderToString(tex, { ...KATEX, output: "mathml", displayMode: display, throwOnError, errorColor: UNKNOWN, macros }));
        } catch {
          // A command that is not known, or TeX nested so deep that KaTeX runs out of room: the next try, or as it stands.
          return null;
        }
      };
      // A formula that defines one of the person's own commands for itself is read without them, as on the page.
      made = drawn(mathMacros(), true) ?? drawn({}, true) ?? drawn(mathMacros(), false);
      known.set(key, made);
    }
    if (made === null) return null;
    const formula = el("m:oMath", null, made);
    return display ? el("m:oMathPara", null, formula) : formula;
  };
}
