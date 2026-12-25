import { describe, expect, it } from "vitest";

import { plainly } from "./plain";
import type { Diagnostic } from "./types";

const said = (message: string, context?: string) => plainly({ file: "main.tex", line: 12, severity: "error", message, context } satisfies Diagnostic);

describe("a build's problems in plain words", () => {
  it("names the command, environment, file or key that is wrong", () => {
    expect(said("Undefined control sequence.", "l.12 See \\textbf{a} \\sectoin")).toContain("does not know \\sectoin.");
    expect(said("Undefined control sequence.")).toContain("a command on this line");
    expect(said("Environment algoritm undefined.")).toContain("“algoritm”");
    expect(said("File `figure1.png' not found.")).toContain("“figure1.png”");
    expect(said("File `nosuch.sty' not found.")).toContain("package nosuch.sty");
    expect(said("natbib: Citation `knuth' on page 1 undefined")).toContain("“knuth” is not in the bibliography");
    expect(said("Reference `sec:method' on page 1 undefined")).toContain("“sec:method”");
    expect(said("\\begin{itemize} on input line 4 ended by \\end{document}.")).toContain("“itemize” is begun and “document” is ended");
    expect(said("Overfull \\hbox (23.55038pt too wide) in paragraph at lines 20--22")).toContain("about 23 points");
  });

  it("leaves what it does not know to TeX's own words", () => {
    expect(said("Package foo Error: bar.")).toBeNull();
  });
});
