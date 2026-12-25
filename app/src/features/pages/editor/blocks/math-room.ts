// How much room a formula will take, told from its TeX alone: for the moment
// KaTeX is still loading, so that the text around it does not move when the
// drawing comes.

/** The width of what one letter, sign or command draws, and of a letter in a raised or lowered place, in em. */
const LETTER = 0.52;
const SIGN = 1.25;
const SMALL = 0.7;

/** Commands that draw nothing of their own. */
const SILENT = /^(?:frac|dfrac|tfrac|sqrt|left|right|big|Big|bigg|Bigg|text|mathrm|mathbf|mathbb|mathcal|mathit|operatorname|begin|end|hat|bar|vec|tilde|dot|displaystyle|limits|label|tag|quad|qquad)$/;
const NAMED = /^(?:sin|cos|tan|log|ln|exp|lim|min|max|det|dim|ker|gcd|deg|arg|sup|inf|Pr)$/;
const RELATION = /^(?:le|leq|ge|geq|ne|neq|approx|equiv|sim|to|rightarrow|Rightarrow|leftarrow|mapsto|in|subset|subseteq|times|cdot|pm|mp|cup|cap|implies|iff)$/;

/** The width of one line of TeX, in em. */
function widthOf(line: string): number {
  // Of a fraction, only the wider half counts.
  const flat = line.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, over: string, under: string) => (over.length > under.length ? over : under)).replace(/\\(?:begin|end)\s*\{[^{}]*\}/g, "");
  let width = 0;
  let small = 0;
  for (const [part, name, script] of flat.matchAll(/\\([a-zA-Z]+)|([_^])(?:\{|[^\\\s{])|[^\s{}]|\}/g)) {
    if (script) {
      if (part.endsWith("{")) small++;
      else width += LETTER * SMALL;
    } else if (part === "}") small = Math.max(0, small - 1);
    else if (name && SILENT.test(name)) continue;
    else width += (name ? (NAMED.test(name) ? name.length * 0.5 : RELATION.test(name) ? SIGN : LETTER) : /[=<>+-]/.test(part) ? SIGN : /[,.()|']/.test(part) ? 0.35 : LETTER) * (small > 0 ? SMALL : 1);
  }
  return width;
}

/** The room `tex` will take, in em of KaTeX's own size of text. */
export function mathRoom(tex: string, displayMode: boolean): { width: number; height: number } {
  const lines = tex.split(/\\\\/).filter((line) => line.trim() !== "");
  const tall = (line: string) => (/\\(?:sum|prod|int|lim)\b/.test(line) ? 2.9 : /\\d?frac\b/.test(line) ? 2.3 : 1.2);
  return {
    width: Math.max(0.5, ...lines.map(widthOf)),
    height: displayMode ? Math.max(1.2, lines.reduce((sum, line) => sum + tall(line), 0) + (lines.length > 1 ? 0.3 * lines.length : 0)) : 1.2,
  };
}
