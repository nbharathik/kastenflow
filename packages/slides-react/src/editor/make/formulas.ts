// Formulas to start from: the shapes an equation is built of, ready to have their letters changed.

interface FormulaStart {
  id: string;
  label: string;
  latex: string;
  /** Drawn on its tile instead, where the whole would be too tall for it. */
  small?: string;
}

export const FORMULAS = [
  { id: "equation", label: "Equation", latex: "E = mc^2" },
  { id: "fraction", label: "Fraction", latex: "\\frac{a}{b}" },
  { id: "root", label: "Root", latex: "\\sqrt{x^2 + y^2}" },
  { id: "sum", label: "Sum", latex: "\\sum_{i=1}^{n} x_i" },
  { id: "integral", label: "Integral", latex: "\\int_{a}^{b} f(x)\\,dx" },
  { id: "limit", label: "Limit", latex: "\\lim_{n \\to \\infty} a_n" },
  { id: "matrix", label: "Matrix", latex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}" },
  { id: "cases", label: "Cases", latex: "|x| = \\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}", small: "\\begin{cases} a \\\\ b \\end{cases}" },
  { id: "lines", label: "Lines", latex: "\\begin{aligned} y &= 2(x + 1) \\\\ &= 2x + 2 \\end{aligned}", small: "\\begin{aligned} y &= a \\\\ &= b \\end{aligned}" },
] as const satisfies readonly FormulaStart[];

export type FormulaId = (typeof FORMULAS)[number]["id"];

/** The one this text is, as it stands. */
export const formulaOf = (latex: string): FormulaId | null => FORMULAS.find((formula) => formula.latex === latex.trim())?.id ?? null;

/** The text with a formula picked: in place of an example nobody changed, else after what was written. */
export function withFormula(latex: string, id: FormulaId): string {
  const picked = FORMULAS.find((formula) => formula.id === id)?.latex ?? "";
  return latex.trim() === "" || formulaOf(latex) !== null ? picked : `${latex.trimEnd()} ${picked}`;
}
