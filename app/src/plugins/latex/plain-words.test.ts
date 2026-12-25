import { describe, expect, it } from "vitest";

import { plainWords } from "./plain-words";
import type { Diagnostic } from "./types";

const d = (message: string, context: string | null = null): Diagnostic => ({ file: "main.tex", line: 1, severity: "error", message, context });

describe("plainWords", () => {
  it("names what TeX stopped at", () => {
    expect(plainWords(d("Undefined control sequence.", "l.12 \\sectoin\n             {Introduction}"))).toBe("LaTeX does not know \\sectoin: it is misspelt, or its package is not loaded");
    expect(plainWords(d("LaTeX Error: Environment algin undefined."))).toContain("the environment algin");
    expect(plainWords(d("LaTeX Error: \\begin{itemize} on input line 4 ended by \\end{document}."))).toBe("\\begin{itemize} on line 4 is closed by \\end{document}");
  });

  it("says what is missing for a reference, a citation and a file", () => {
    expect(plainWords(d("Reference `eq:1' on page 1 undefined"))).toBe("No \\label{eq:1} for this reference");
    expect(plainWords(d("Citation 'knuth84' on page 2 undefined"))).toBe("knuth84 is not in the bibliography");
    expect(plainWords(d("File `tikz.sty' not found"))).toBe("The package tikz.sty is not installed: check its name, or install it");
    expect(plainWords(d("File `figure1.png' not found"))).toBe("The file figure1.png was not found");
  });

  it("leaves everything else as TeX said it", () => {
    for (const message of ["Undefined control sequence.", "Something new", "Overfull box"]) expect(plainWords(d(message))).toBe(message);
  });
});
