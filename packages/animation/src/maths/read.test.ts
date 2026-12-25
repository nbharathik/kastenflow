import { describe, expect, it } from "vitest";

import { katexMacros, readMathCommands } from "./read";

describe("the person's own maths commands", () => {
  it("reads the ways LaTeX has to write one, over more than one line and past comments", () => {
    const { commands, mistakes } = readMathCommands(
      "% sets\n\\usepackage{amsmath}\n\\newcommand{\\R}{\\mathbb{R}} % reals, 100\\% of them\n\\newcommand\\norm[1]{\n  \\lVert #1 \\rVert}\n\\def\\d#1#2{\\frac{d#1}{d#2}}\n\\DeclareMathOperator*{\\argmin}{arg\\,min}\n\\renewcommand{\\R}{\\mathbf{R}}\n",
    );
    expect(mistakes).toEqual([]);
    expect(commands.map((c) => [c.name, c.args, c.line])).toEqual([["\\norm", 1, 4], ["\\d", 2, 6], ["\\argmin", 0, 7], ["\\R", 0, 8]]);
    expect(katexMacros(commands)["\\argmin"]).toBe("\\operatorname*{arg\\,min}");
  });

  it("names the line of a mistake and keeps the others", () => {
    const { commands, mistakes } = readMathCommands(
      "\\newcommand{\\a}{1}\nnot a command\n\\newcommand{\\b2}{x}\n\\newcommand{\\c}[1]{#2}\n\\newcommand{\\o}[2][x]{#1#2}\n\\newcommand{\\a}{2}\n\\newcommand{\\open}{\\frac{1}\n\\newcommand{\\z}{26}\n",
    );
    expect(commands.map((c) => c.name)).toEqual(["\\a", "\\z"]);
    expect(mistakes.map((m) => m.line)).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it("gives KaTeX every argument, one the text leaves out as well", () => {
    expect(katexMacros([{ name: "\\x", args: 2, body: "#1", line: 1 }])).toEqual({ "\\x": "\\@firstoftwo{#1}{#2}" });
  });
});
