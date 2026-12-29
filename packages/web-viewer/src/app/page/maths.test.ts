import katex from "katex";
import { expect, it } from "vitest";

import { macrosOf } from "./katex";
import { commandsText, onCommands, setCommands } from "./maths";

it("takes the vault's commands into KaTeX, and leaves out a line that is wrong", () => {
  const macros = macrosOf(
    "% sets\n\\usepackage{amsmath}\n\\newcommand{\\R}{\\mathbf{R}} % reals\n\\newcommand\\norm[1]{\n  \\lVert #1 \\rVert}\n\\def\\d#1#2{\\frac{d#1}{d#2}}\n\\newcommand{\\bad}{\\frac{1}\n\\DeclareMathOperator*{\\argmin}{arg\\,min}",
  );
  expect(Object.keys(macros).sort()).toEqual(["\\R", "\\argmin", "\\d", "\\norm"]);
  expect(katex.renderToString("\\argmin_x \\norm{x} \\d{x}{t} \\R", { macros: { ...macros } })).toContain("mathbf");
});

it("says when the commands change", () => {
  let heard = 0;
  const stop = onCommands(() => heard++);
  setCommands("\\def\\a{1}");
  setCommands("\\def\\a{1}");
  stop();
  setCommands("");
  expect([heard, commandsText()]).toEqual([1, ""]);
});
